import { TrendingDown, TrendingUp } from "lucide-react";
import type { MarketTicker } from "../types";

interface MarketTickerBarProps {
  tickers: MarketTicker[];
  onTickerClick: (ticker: MarketTicker) => void;
}

export function MarketTickerBar({ tickers, onTickerClick }: MarketTickerBarProps) {
  if (!tickers.length) return null;
  const doubled = [...tickers, ...tickers];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 h-11 border-t border-slate-700/70 bg-[#0d121b]/96 overflow-hidden flex items-center">
      <div className="animate-ticker flex items-center">
        {doubled.map((item, idx) => {
          const isUp = item.change_pct >= 0;
          return (
            <button
              key={`${item.symbol}-${idx}`}
              onClick={() => onTickerClick(item)}
              className="flex items-center gap-2.5 px-5 py-1.5 text-xs hover:bg-slate-800/60 transition-colors cursor-pointer whitespace-nowrap border-r border-slate-800/80"
            >
              <span className="font-medium text-slate-300">{item.name}</span>
              <span className="font-mono text-slate-100">{item.price}</span>
              <span
                className={`inline-flex items-center gap-0.5 font-mono font-medium ${
                  isUp ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {isUp ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {isUp ? "+" : ""}
                {item.change_pct.toFixed(2)}%
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
