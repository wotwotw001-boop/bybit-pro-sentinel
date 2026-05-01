import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import { RestClientV5 } from "bybit-api";
import { RSI, EMA, MACD } from "technicalindicators";

const PORT = 3000;

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: "*" }
  });

  app.use(express.json());

  // Bot State
  const CONFIG_PATH = path.join(process.cwd(), "bot-config-storage.json");
  
  let botConfig = {
    apiKey: "",
    apiSecret: "",
    dryRun: false,
    category: "linear" as const,
    quantityUsdt: 10,
    useAutoQuantity: true,
    balancePercentage: 10,
    entryThreshold: 40,
    leverage: 10,
    trailingStopEnabled: true,
    trailingStopCallback: 0.3,
    maxObservedPnL: 0,
    stopLossPercent: 2.0,
    takeProfitPercent: 1.5,
    scanInterval: 60000,
    isActive: false
  };

  // Load persistence
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      botConfig = { ...botConfig, ...saved };
    } catch (e) {
      console.error("Failed to load config");
    }
  }

  const saveConfig = () => {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(botConfig, null, 2));
  };

  let scanResults: any[] = [];
  let logs: string[] = [];
  let walletBalance: string = "0.00";
  let unrealizedPnl: string = "0.00"; // New: Track PnL
  let isScanning = false;
  let activePosition: any = null;

  const addLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString();
    const formattedMsg = `[${timestamp}] ${msg}`;
    logs.unshift(formattedMsg);
    if (logs.length > 100) logs.pop();
    io.emit("bot-logs", logs);
    console.log(formattedMsg);
  };

  // Bybit Client
  let bybit: RestClientV5 | null = null;

  const getBybitClient = () => {
    if (!botConfig.apiKey || !botConfig.apiSecret) return null;
    if (!bybit) {
      bybit = new RestClientV5({
        key: botConfig.apiKey,
        secret: botConfig.apiSecret,
        testnet: false,
      });
    }
    return bybit;
  };

  const fetchBalance = async () => {
    const client = getBybitClient();
    if (!client) return;
    try {
      // 1. Get Wallet Balance
      const res = await client.getWalletBalance({
        accountType: 'UNIFIED',
        coin: 'USDT'
      });
      if (res.retCode === 0 && res.result.list.length > 0) {
        walletBalance = (res.result.list[0] as any).totalEquity || (res.result.list[0] as any).totalWalletBalance || "0.00";
        io.emit("wallet-update", walletBalance);
      }

      // 2. Sync Active Position & PnL
      const posRes = await client.getPositionInfo({
        category: botConfig.category,
        settleCoin: 'USDT'
      });
      if (posRes.retCode === 0 && posRes.result.list.length > 0) {
          const activePos = posRes.result.list.find((p: any) => parseFloat(p.size) !== 0);
          if (activePos) {
              const pnl = parseFloat(activePos.unrealisedPnl || "0");
              const pnlPct = (pnl / (parseFloat(activePos.positionValue) || 1)) * 100;
              const pnlColor = pnl >= 0 ? "#00ff41" : "#ff3131";
              
              // Logika Trailing Stop manual
              if (pnlPct > botConfig.maxObservedPnL) {
                  botConfig.maxObservedPnL = pnlPct;
              }

              // Jika profit sudah di atas target MINIMAL, dan turun sebesar callback
              // Atau jika profit sangat tinggi tapi mulai berbalik
              const shouldTrailingClose = 
                  botConfig.trailingStopEnabled && 
                  botConfig.maxObservedPnL > botConfig.takeProfitPercent && 
                  (botConfig.maxObservedPnL - pnlPct) >= botConfig.trailingStopCallback;

              if (shouldTrailingClose) {
                  addLog(`TRAILING STOP TRIGGERED: Closing ${activePos.symbol} to lock profit at ${pnlPct.toFixed(2)}% (Peak: ${botConfig.maxObservedPnL.toFixed(2)}%)`);
                  client.submitOrder({
                    category: botConfig.category,
                    symbol: activePos.symbol,
                    side: activePos.side === "Buy" ? "Sell" : "Buy",
                    orderType: "Market",
                    qty: activePos.size,
                    reduceOnly: true
                  }).catch(e => addLog(`Close Error: ${e}`));
              }

              activePosition = {
                  symbol: activePos.symbol,
                  entryPrice: activePos.avgPrice,
                  status: "LIVE",
                  pnl: pnl.toFixed(4),
                  pnlPct: pnlPct.toFixed(2),
                  pnlColor,
                  isTrailing: pnlPct > botConfig.takeProfitPercent
              };
              io.emit("active-position", activePosition);
          } else if (activePosition && activePosition.status === "LIVE") {
              activePosition = null;
              botConfig.maxObservedPnL = 0; // Reset
              io.emit("active-position", null);
          }
      }
    } catch (e) {
      addLog(`Sync Error: ${e}`);
    }
  };

  const calculateIndicators = (klines: any[]) => {
    const closes = klines.map(k => parseFloat(k[4]));
    const volumes = klines.map(k => parseFloat(k[5]));
    if (closes.length < 200) return null;

    const rsiValues = RSI.calculate({ values: closes, period: 14 });
    const ema200Values = EMA.calculate({ values: closes, period: 200 });
    const macdValues = MACD.calculate({
        values: closes,
        fastPeriod: 12,
        slowPeriod: 26,
        signalPeriod: 9,
        SimpleMAOscillator: false,
        SimpleMASignal: false
    });

    // Volume Analysis
    const lastVolume = volumes[volumes.length - 1];
    const avgVolume = volumes.slice(-10).reduce((a, b) => a + b, 0) / 10;
    const volumeIncreasing = lastVolume > avgVolume * 1.25;

    return {
      rsi: rsiValues[rsiValues.length - 1],
      ema200: ema200Values[ema200Values.length - 1],
      macd: macdValues[macdValues.length - 1],
      volumeIncreasing,
      currentPrice: closes[closes.length - 1]
    };
  };

  const scanMarket = async () => {
    if (isScanning || !botConfig.isActive) return;
    isScanning = true;
    addLog("Searching for opportunities across all symbols...");

    try {
      const client = new RestClientV5({ testnet: false });
      const instrumentRes = await client.getInstrumentsInfo({ category: botConfig.category });
      const symbols = instrumentRes.result.list.filter((s: any) => s.status === "Trading" && s.quoteCoin === "USDT");

      const results: any[] = [];

      for (const item of symbols.slice(0, 100)) { // Increased to 100 symbols per scan cycle
        try {
          const klineRes = await client.getKline({
            category: botConfig.category,
            symbol: item.symbol,
            interval: "60", // 1h candles for safety
            limit: 250
          });

          const indicators = calculateIndicators(klineRes.result.list.reverse());
          if (!indicators) continue;

          let probability = 0;
          let conditions = [];

          // 1. RSI < 30 (Oversold) - 25%
          if (indicators.rsi < 30) {
              probability += 25;
              conditions.push("RSI < 30");
          }
          // 2. Price > EMA 200 (Long-term Bullish) - 25%
          if (indicators.currentPrice > indicators.ema200) {
              probability += 25;
              conditions.push("Price > EMA200");
          }
          // 3. MACD Bullish Trend (MACD > Signal) - 25%
          if (indicators.macd && (indicators.macd as any).MACD > (indicators.macd as any).signal) {
              probability += 25;
              conditions.push("MACD Bullish");
          }
          // 4. Volume Surge (Validation) - 25%
          if (indicators.volumeIncreasing) {
              probability += 25;
              conditions.push("Volume Rising");
          }

          results.push({
            symbol: item.symbol,
            price: indicators.currentPrice,
            rsi: indicators.rsi.toFixed(2),
            ema200: indicators.ema200.toFixed(2),
            probability,
            conditions
          });

          // Check if we should trade
          if (probability >= botConfig.entryThreshold && !activePosition && botConfig.isActive) {
            await handleTradeProposal(item.symbol, indicators.currentPrice, probability);
          }

        } catch (e) {
          continue;
        }
      }

      scanResults = results.sort((a, b) => b.probability - a.probability);
      io.emit("scan-results", scanResults);
      addLog(`Scan complete. Found ${scanResults.length} symbols with analyzed data.`);

    } catch (error) {
      addLog(`Scan Error: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      isScanning = false;
    }
  };

  const handleTradeProposal = async (symbol: string, price: number, probability: number) => {
    if (botConfig.dryRun) {
      addLog(`[DRY RUN] Signal detected on ${symbol}. Price: ${price}. Probability: ${probability}%.`);
      activePosition = { symbol, entryPrice: price, status: "DRY_RUN", probability };
      io.emit("active-position", activePosition);
      return;
    }

    const client = getBybitClient();
    if (!client) {
      addLog(`Error: API Keys missing for real trade on ${symbol}`);
      return;
    }

    try {
      let finalQty: string;
      const currentBalanceNum = parseFloat(walletBalance);

      if (botConfig.useAutoQuantity && currentBalanceNum > 0) {
        // Margin available
        const marginAmount = (currentBalanceNum * (botConfig.balancePercentage / 100));
        const safeMargin = Math.max(marginAmount, 5); // At least $5 margin if possible
        
        // Final position value with leverage
        const positionValue = safeMargin * botConfig.leverage;
        finalQty = (positionValue / price).toFixed(3);
        
        addLog(`AUTO QUANTITY: Using $${safeMargin.toFixed(2)} margin @ ${botConfig.leverage}x leverage (Size: $${positionValue.toFixed(2)})`);
      } else {
        const positionValue = botConfig.quantityUsdt * botConfig.leverage;
        finalQty = (positionValue / price).toFixed(3);
      }

      addLog(`EXECUTING REAL TRADE: Long ${symbol} at ${price} (Qty: ${finalQty})`);
      
      // 0. Set Leverage first (Safety)
      try {
        await client.setLeverage({
            category: botConfig.category,
            symbol: symbol,
            buyLeverage: botConfig.leverage.toString(),
            sellLeverage: botConfig.leverage.toString()
        });
      } catch (err) {}

      // 0.1 Set Margin Mode to Cross (Standard for bots)
      try {
        await client.setMarginMode({
            category: botConfig.category,
            symbol: symbol,
            marginMode: 'CROSS'
        });
      } catch (err) {}

      // Calculate SL/TP prices
      const slPrice = (price * (1 - botConfig.stopLossPercent / 100)).toFixed(4);
      const tpPrice = (price * (1 + botConfig.takeProfitPercent / 100)).toFixed(4);

      // 1. Place Order
      const order = await client.submitOrder({
        category: botConfig.category,
        symbol: symbol,
        side: "Buy",
        orderType: "Market",
        qty: finalQty,
        stopLoss: slPrice,
        takeProfit: tpPrice,
        tpslMode: "Full",
      });

      if (order.retCode === 0) {
        addLog(`SUCCESS: Order placed for ${symbol}. SL: ${slPrice}, TP: ${tpPrice}`);
        activePosition = { symbol, entryPrice: price, status: "OPEN", sl: slPrice, tp: tpPrice };
        io.emit("active-position", activePosition);
      } else {
        addLog(`ORDER FAILED: ${order.retMsg}`);
      }
    } catch (error) {
        addLog(`Trade Execution Error: ${error}`);
    }
  };

  const closeAllPositions = async () => {
    const client = getBybitClient();
    if (!client) return;
    try {
      addLog("SHUTDOWN SEQUENCE: Closing all active positions...");
      const posRes = await client.getPositionInfo({
        category: botConfig.category,
        settleCoin: 'USDT'
      });
      
      if (posRes.retCode === 0 && posRes.result.list.length > 0) {
        for (const pos of posRes.result.list) {
          if (parseFloat(pos.size) !== 0) {
            await client.submitOrder({
              category: botConfig.category,
              symbol: pos.symbol,
              side: pos.side === "Buy" ? "Sell" : "Buy",
              orderType: "Market",
              qty: pos.size,
              reduceOnly: true
            });
            addLog(`CLOSED: ${pos.symbol} position finalized.`);
          }
        }
      }
    } catch (e) {
      addLog(`Error during shutdown: ${e}`);
    }
  };

  // API Routes
  app.post("/api/config", async (req, res) => {
    const oldState = botConfig.isActive;
    botConfig = { ...botConfig, ...req.body };
    
    if (req.body.apiKey || req.body.apiSecret) {
        bybit = null; // Re-init client
        fetchBalance();
    }

    if (oldState === true && botConfig.isActive === false) {
        await closeAllPositions();
    }

    saveConfig();
    res.json({ status: "ok", config: botConfig });
    addLog(`System Update: Config Saved. Bot is ${botConfig.isActive ? "ONLINE" : "OFFLINE"}.`);
  });

  app.get("/api/state", (req, res) => {
    res.json({
      config: botConfig,
      scanResults,
      logs,
      activePosition,
      walletBalance
    });
  });

  // Bot Loop
  setInterval(() => {
    if (botConfig.isActive) {
        scanMarket();
    }
  }, botConfig.scanInterval);

  // Frequent PnL and Balance Sync (every 5s for live feedback)
  setInterval(() => {
    if (botConfig.isActive) {
        fetchBalance();
    }
  }, 5000);

  // Vite Integrasi
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => res.sendFile(path.join(distPath, "index.html")));
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    addLog(`Bybit Pro Sentinel Server running on http://localhost:${PORT}`);
  });
}

startServer();
