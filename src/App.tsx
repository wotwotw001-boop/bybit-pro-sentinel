import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { 
  BarChart3, 
  Play, 
  Square, 
  Settings, 
  Activity, 
  History, 
  AlertCircle, 
  Zap,
  TrendingUp,
  ShieldCheck,
  Cpu,
  LogIn
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface ScanResult {
  symbol: string;
  price: number;
  rsi: string;
  ema200: string;
  probability: number;
  conditions: string[];
}

interface BotConfig {
  apiKey: string;
  apiSecret: string;
  dryRun: boolean;
  category: string;
  quantityUsdt: number;
  stopLossPercent: number;
  takeProfitPercent: number;
  scanInterval: number;
  isActive: boolean;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'settings' | 'history'>('dashboard');
  const [config, setConfig] = useState<BotConfig>({
    apiKey: '',
    apiSecret: '',
    dryRun: true,
    category: 'linear',
    quantityUsdt: 10,
    stopLossPercent: 3.0,
    takeProfitPercent: 5.0,
    scanInterval: 60000,
    isActive: false
  });
  const [results, setResults] = useState<ScanResult[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [walletBalance, setWalletBalance] = useState<string>("0.00");
  const [activePosition, setActivePosition] = useState<any>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const newSocket = io();
    setSocket(newSocket);

    newSocket.on('bot-logs', (updatedLogs: string[]) => setLogs(updatedLogs));
    newSocket.on('scan-results', (updatedResults: ScanResult[]) => setResults(updatedResults));
    newSocket.on('active-position', (pos: any) => setActivePosition(pos));
    newSocket.on('wallet-update', (bal: string) => setWalletBalance(bal));

    fetch('/api/state')
      .then(res => res.json())
      .then(data => {
        setConfig(data.config);
        setResults(data.scanResults);
        setLogs(data.logs);
        setActivePosition(data.activePosition);
        setWalletBalance(data.walletBalance);
      });

    return () => {
      newSocket.close();
    };
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const updateConfig = async (newConfig: Partial<BotConfig>) => {
    const updated = { ...config, ...newConfig };
    setConfig(updated);
    await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated)
    });
  };

  const toggleBot = () => {
    updateConfig({ isActive: !config.isActive });
  };

  return (
    <div className="flex flex-col h-screen w-full bg-[#0a0a0a] text-[#e0e0e0] font-mono overflow-hidden">
      {/* Header */}
      <header className="h-auto md:h-16 border-b border-[#222] flex flex-col md:flex-row items-center justify-between px-6 py-4 md:py-0 bg-[#0d0d0d] shrink-0 gap-4">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <div className={cn("w-3 h-3 rounded-full shadow-[0_0_8px]", config.isActive ? "bg-[#00ff41] shadow-[#00ff41]" : "bg-[#666] shadow-[#666]")}></div>
          <h1 className="text-lg md:text-xl font-bold tracking-tight text-[#f2a900]">
            BYBIT PRO SENTINEL
          </h1>
        </div>
        
        <div className="flex flex-wrap gap-4 md:gap-8 text-[9px] md:text-[10px] uppercase tracking-widest items-center w-full md:w-auto justify-between md:justify-end">
          <nav className="flex items-center bg-[#151515] border border-[#222] rounded overflow-hidden">
            <button 
              onClick={() => setActiveTab('dashboard')}
              className={cn("px-3 md:px-4 py-2 transition-colors", activeTab === 'dashboard' ? "bg-[#f2a900] text-[#0a0a0a] font-bold" : "text-[#666]")}
            >
              MONITOR
            </button>
            <button 
              onClick={() => setActiveTab('settings')}
              className={cn("px-3 md:px-4 py-2 border-l border-[#222] transition-colors", activeTab === 'settings' ? "bg-[#f2a900] text-[#0a0a0a] font-bold" : "text-[#666]")}
            >
              CONFIG
            </button>
          </nav>

          <div className="flex gap-4 md:gap-8">
            <div className="flex flex-col">
              <span className="text-[#666]">Mode</span>
              <span className={config.dryRun ? "text-[#f2a900]" : "text-[#00ff41]"}>
                {config.dryRun ? "DEBUG" : "LIVE"}
              </span>
            </div>
            <button 
              onClick={toggleBot}
              className={cn(
                "px-3 py-1.5 border text-[9px] font-bold tracking-[0.1em] transition-all active:scale-95",
                config.isActive ? "border-red-500 text-red-500" : "border-[#f2a900] text-[#f2a900]"
              )}
            >
              {config.isActive ? "[STOP]" : "[RUN]"}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Fixed Aside for Dashboard View */}
        {activeTab === 'dashboard' && (
          <aside className="w-full md:w-80 border-b md:border-b-0 md:border-r border-[#222] bg-[#0d0d0d] p-4 md:p-6 flex flex-row md:flex-col gap-4 md:gap-8 shrink-0 overflow-x-auto md:overflow-x-visible custom-scrollbar">
            <section className="shrink-0 min-w-[150px]">
              <h2 className="hidden md:flex text-[10px] text-[#666] uppercase mb-4 tracking-widest items-center gap-2">
                <Settings size={12} /> Parameters
              </h2>
              <div className="space-y-2 md:space-y-3">
                <ParameterItem label="WALLET" value={`$${walletBalance}`} color="#00ff41" />
                <div className="hidden md:block space-y-3">
                  <ParameterItem label="LEVERAGE" value={`${(config as any).leverage || 10}X`} color="#f2a900" />
                  <ParameterItem label="T/P %" value={`${config.takeProfitPercent}%`} color="#00ff41" />
                </div>
              </div>
            </section>

            <section className="flex-1 md:mt-auto min-w-[180px]">
              <h2 className="hidden md:block text-[10px] text-[#666] uppercase mb-4 tracking-widest">Live Performance</h2>
              <div className={cn(
                "bg-[#111] border p-2 md:p-4 rounded text-center transition-all h-full md:h-auto flex flex-col items-center justify-center md:block",
                activePosition ? "border-[#f2a900] bg-[#f2a900]/5" : "border-[#222]"
              )}>
                {activePosition ? (
                  <div className="text-left space-y-1 md:space-y-3 w-full">
                    <div className="flex justify-between items-center">
                      <span className="text-sm md:text-lg font-bold text-[#f2a900] tracking-tighter truncate">{activePosition.symbol}</span>
                      <span className="text-[8px] md:text-[10px] bg-[#f2a900] text-[#0a0a0a] px-1 font-bold">LIVE</span>
                    </div>
                    {activePosition.pnl && (
                      <div className="flex flex-col items-center justify-center py-1 md:py-2">
                        <span className="text-[8px] text-[#666] uppercase font-bold">
                          {activePosition.isTrailing ? 'TRAIILING ACTIVE' : 'UNREALIZED P/L'}
                        </span>
                        <span className="text-sm md:text-2xl font-black" style={{ color: activePosition.pnlColor || '#00ff41' }}>
                          {parseFloat(activePosition.pnl) >= 0 ? '+' : ''}${activePosition.pnl}
                        </span>
                        <div className="flex items-center gap-2">
                           <span className="text-[10px] font-bold" style={{ color: activePosition.pnlColor || '#00ff41' }}>
                            ({activePosition.pnlPct}%)
                           </span>
                           {activePosition.isTrailing && (
                             <span className="text-[8px] px-1 bg-[#00ff41] text-[#0a0a0a] font-bold">LOCKED</span>
                           )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs md:text-2xl font-bold text-[#333]">IDLE_MODE</div>
                )}
              </div>
            </section>
          </aside>
        )}

        <section className="flex-1 flex flex-col bg-[#080808] overflow-hidden">
          <AnimatePresence mode="wait">
            {activeTab === 'dashboard' ? (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="flex-1 flex flex-col overflow-hidden"
              >
                {/* Top: TradingView Chart */}
                <div className="h-1/2 md:h-2/3 border-b border-[#222] relative group shrink-0">
                  <header className="absolute top-4 left-4 z-10 flex items-center gap-3">
                    <div className="bg-[#0a0a0a]/90 border border-[#f2a900]/40 px-3 py-1.5 rounded flex items-center gap-3 shadow-xl">
                       <Activity size={14} className="text-[#f2a900]" />
                       <span className="text-[10px] font-black text-[#f2a900] tracking-widest uppercase">
                         {activePosition?.symbol || (results[0]?.symbol) || "WAITING_FOR_DATA"}
                       </span>
                    </div>
                  </header>

                  {activePosition || results.length > 0 ? (
                    <iframe 
                      key={activePosition?.symbol || results[0]?.symbol}
                      src={`https://s.tradingview.com/widgetembed/?frameElementId=tradingview_762c9&symbol=BYBIT%3A${activePosition?.symbol || (results[0]?.symbol)}&interval=60&hidesidetoolbar=1&hidetoptoolbar=1&symboledit=1&saveimage=1&toolbarbg=f1f3f6&studies=%5B%5D&theme=dark&style=1&timezone=Etc%2FUTC&studies_overrides=%7B%7D&overrides=%7B%7D&enabled_features=%5B%5D&disabled_features=%5B%5D&locale=en&utm_source=localhost&utm_medium=widget&utm_campaign=chart&utm_term=BYBIT%3ABTCUSDT`}
                      className="w-full h-full border-none"
                      title="TradingView Chart"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#0a0a0a] text-[#333] gap-4">
                       <Zap size={40} className="opacity-10 animate-pulse" />
                       <div className="text-[10px] font-bold tracking-[0.3em] uppercase italic">Awaiting Market Telemetry...</div>
                    </div>
                  )}
                </div>

                {/* Bottom: Results & Logs Matrix */}
                <div className="flex-1 flex overflow-hidden flex-col md:flex-row">
                  {/* Results Column */}
                  <div className="flex-1 border-b md:border-b-0 md:border-r border-[#222] flex flex-col min-h-0 bg-[#0a0a0a]">
                     <header className="p-3 border-b border-[#222] bg-[#0d0d0d] flex justify-between items-center">
                        <span className="text-[9px] font-bold text-[#666] tracking-widest uppercase">Probabilistic Opportunity Matrix</span>
                        <span className="text-[8px] text-[#444]">{results.slice(0, 15).length} NODES_ONLINE</span>
                     </header>
                     <div className="flex-1 overflow-y-auto custom-scrollbar">
                        {results.slice(0, 15).map((res, i) => (
                          <div key={i} className="group p-3 border-b border-[#151515] hover:bg-[#111] transition-all flex items-center justify-between cursor-pointer">
                            <div>
                               <div className="font-bold text-[#f2a900] text-sm group-hover:translate-x-1 transition-transform">{res.symbol}</div>
                               <div className="text-[8px] text-[#666] flex gap-3 uppercase font-bold mt-1">
                                  <span>RSI: {res.rsi}</span>
                                  <span>TREND: {res.price > parseFloat(res.ema200) ? 'Bullish' : 'Bearish'}</span>
                               </div>
                            </div>
                            <div className="text-right">
                               <div className={cn("text-lg font-black leading-none mb-1", res.probability > 60 ? "text-[#00ff41]" : "text-[#444]")}>
                                 {res.probability}%
                               </div>
                               <div className="text-[8px] font-bold text-[#666] uppercase">Est. Confidence</div>
                            </div>
                          </div>
                        ))}
                        {results.length === 0 && (
                          <div className="p-10 text-center space-y-4">
                             <div className="text-[9px] text-[#222] uppercase font-bold animate-pulse">Scanning Global Orderbooks...</div>
                          </div>
                        )}
                     </div>
                  </div>

                  {/* Logs Column */}
                  <div className="flex-1 flex flex-col min-h-0 md:min-h-full bg-[#050505]">
                     <header className="p-3 border-b border-[#222] bg-[#0d0d0d] flex justify-between items-center">
                        <span className="text-[9px] font-bold text-[#666] tracking-widest uppercase">System Execution Terminal</span>
                        <div className="flex gap-1">
                           <div className="w-1.5 h-1.5 rounded-full bg-red-500/10"></div>
                           <div className="w-1.5 h-1.5 rounded-full bg-green-500/10"></div>
                        </div>
                     </header>
                     <div className="flex-1 overflow-y-auto p-4 flex flex-col-reverse custom-scrollbar font-mono">
                        {logs.map((log, i) => (
                          <div key={i} className={cn(
                            "text-[10px] py-0.5 mb-1 group flex gap-3",
                            log.includes('SUCCESS') ? "text-[#00ff41]" : log.includes('ERROR') ? "text-red-500" : "text-[#555]"
                          )}>
                             <span className="opacity-20 shrink-0">[{log.match(/\[(.*?)\]/)?.[1] || '::'}]</span>
                             <span className="opacity-90">{log.replace(/\[.*?\]/, '').trim()}</span>
                          </div>
                        ))}
                        <div ref={logEndRef} />
                     </div>
                  </div>
                </div>
              </motion.div>
            ) : activeTab === 'settings' ? (
                <motion.div 
                  key="settings"
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className="max-w-2xl mx-auto w-full pt-8 space-y-8"
                >
                  <div className="bg-[#0d0d0d] border border-[#222] p-8 space-y-8">
                    <header className="border-b border-[#222] pb-6">
                      <h2 className="text-xl font-bold text-[#f2a900] uppercase tracking-wide">Kernel Configurations</h2>
                    </header>

                      <div className="grid grid-cols-2 gap-8">
                        <div className="space-y-4">
                           <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-[#666] uppercase tracking-widest">Entry Threshold (%)</label>
                              <span className="text-[#f2a900] text-xs font-bold">{config.entryThreshold}%</span>
                           </div>
                           <input 
                              type="range" min="30" max="90" step="5"
                              value={config.entryThreshold}
                              onChange={(e) => updateConfig({ entryThreshold: parseInt(e.target.value) })}
                              className="w-full accent-[#f2a900]"
                           />
                        </div>
                        <div className="space-y-4">
                           <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-[#666] uppercase tracking-widest">Auto Quantity Mode</label>
                              <button 
                                onClick={() => updateConfig({ useAutoQuantity: !config.useAutoQuantity })}
                                className={cn("px-2 py-0.5 text-[8px] font-bold border", config.useAutoQuantity ? "border-[#00ff41] text-[#00ff41]" : "border-[#444] text-[#444]")}
                              >
                                {config.useAutoQuantity ? "ACTIVE" : "DISABLED"}
                              </button>
                           </div>
                           {config.useAutoQuantity ? (
                             <div className="flex items-center gap-4">
                                <input 
                                  type="number" 
                                  value={config.balancePercentage}
                                  onChange={(e) => updateConfig({ balancePercentage: parseFloat(e.target.value) })}
                                  className="w-20 bg-[#111] border border-[#222] rounded p-2 text-xs text-[#f2a900]"
                                />
                                <span className="text-[10px] text-[#666] uppercase font-bold">% OF WALLET</span>
                             </div>
                           ) : (
                             <InputBox label="FIXED QTY (USDT)" value={config.quantityUsdt} onChange={(v) => updateConfig({ quantityUsdt: v })} />
                           )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-8">
                        <div className="space-y-2">
                           <label className="text-[10px] font-bold text-[#666] uppercase tracking-widest">API_KEY</label>
                           <input 
                              type="password" 
                              value={config.apiKey}
                              onChange={(e) => updateConfig({ apiKey: e.target.value })}
                              className="w-full bg-[#111] border border-[#222] rounded p-3 text-sm focus:border-[#f2a900] outline-none transition-colors"
                              placeholder="BYBIT_ACCESS_KEY"
                           />
                        </div>
                        <div className="space-y-2">
                           <label className="text-[10px] font-bold text-[#666] uppercase tracking-widest">API_SECRET</label>
                           <input 
                              type="password" 
                              value={config.apiSecret}
                              onChange={(e) => updateConfig({ apiSecret: e.target.value })}
                              className="w-full bg-[#111] border border-[#222] rounded p-3 text-sm focus:border-[#f2a900] outline-none transition-colors"
                              placeholder="BYBIT_SECRET_HASH"
                           />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 pt-4">
                        <InputBox label="LEVERAGE" value={(config as any).leverage || 10} onChange={(v) => updateConfig({ leverage: v })} />
                        <InputBox label="STOP LOSS (%)" value={config.stopLossPercent} onChange={(v) => updateConfig({ stopLossPercent: v })} />
                        <InputBox label="AUTO TAKE PROFIT (%)" value={config.takeProfitPercent} onChange={(v) => updateConfig({ takeProfitPercent: v })} />
                        <div className="space-y-2">
                           <label className="text-[10px] font-bold text-[#666] uppercase">Trailing Mode</label>
                           <button 
                             onClick={() => updateConfig({ trailingStopEnabled: !(config as any).trailingStopEnabled })}
                             className={cn("w-full py-2 text-[10px] font-bold border", (config as any).trailingStopEnabled ? "border-[#00ff41] text-[#00ff41]" : "border-[#444] text-[#444]")}
                           >
                             {(config as any).trailingStopEnabled ? "DYNAMIC PROFIT" : "FIXED TP"}
                           </button>
                        </div>
                      </div>

                      <div className="pt-8 border-t border-[#222] flex justify-between items-center">
                        <div className="flex items-center gap-4">
                           <button 
                             onClick={() => updateConfig({ dryRun: !config.dryRun })}
                             className={cn(
                               "px-6 py-2 border text-[10px] font-bold uppercase tracking-widest transition-all",
                               config.dryRun 
                                ? "bg-[#f2a900] text-[#0a0a0a] border-[#f2a900]" 
                                : "border-[#222] text-[#666] hover:text-[#bbb]"
                             )}
                           >
                             DRY RUN: {config.dryRun ? "ON" : "OFF"}
                           </button>
                           <span className="text-[10px] text-[#444] italic">* When ON, orders are simulated in logs only.</span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
              ) : (
                <motion.div 
                  key="history"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex flex-col h-full bg-[#0d0d0d] border border-[#222] rounded"
                >
                   <div className="p-4 border-b border-[#222] bg-[#151515] flex justify-between items-center">
                      <span className="text-[10px] font-bold text-[#666] uppercase tracking-widest">Global Activity Log</span>
                      <button onClick={() => setLogs([])} className="text-[10px] text-[#444] hover:text-[#f2a900] underline">CLEAR_CACHE</button>
                   </div>
                   <div className="p-6 overflow-y-auto font-mono text-xs space-y-2 opacity-80">
                      {logs.map((log, i) => (
                        <div key={i} className={cn(
                          "flex gap-4 border-l border-transparent pl-4 hover:border-[#222]",
                          log.includes('SUCCESS') ? "text-[#00ff41]" : log.includes('ERROR') ? "text-red-500" : "text-[#888]"
                        )}>
                          <span className="shrink-0 opacity-40">{log.match(/\[(.*?)\]/)?.[0] || '---'}</span>
                          <span>{log.replace(/\[.*?\]/, '').trim()}</span>
                        </div>
                      ))}
                   </div>
                </motion.div>
              )}
            </AnimatePresence>
        </section>
      </main>
    </div>
  );
}

function ParameterItem({ label, value, color }: { label: string, value: string, color: string }) {
  return (
    <div 
      className="flex justify-between items-center bg-[#151515] border-l-2 p-3 transition-all hover:bg-[#1c1c1c]"
      style={{ borderLeftColor: color }}
    >
      <span className="text-[10px] font-bold text-[#666] tracking-wider">{label}</span>
      <span className="text-xs font-bold text-white transition-all">{value}</span>
    </div>
  );
}

function InputBox({ label, value, onChange }: { label: string, value: number, onChange: (v: number) => void }) {
  return (
    <div className="space-y-2">
      <label className="text-[10px] font-bold text-[#666] uppercase tracking-widest">{label}</label>
      <div className="relative group">
        <input 
          type="number" 
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="w-full bg-[#111] border border-[#222] rounded p-3 text-sm focus:border-[#f2a900] outline-none transition-all"
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-[#333] font-bold">VAL</div>
      </div>
    </div>
  );
}

