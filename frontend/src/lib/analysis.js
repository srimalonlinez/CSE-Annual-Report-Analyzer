/* Every analysis a company page offers, in one place, so menus, the quick view, the sidebar and the tabs all say the same thing. */
import { Activity, Building2, FileSpreadsheet, LayoutGrid, Network, Scale, TrendingUp } from "lucide-react";

export const ANALYSES = [
  { tab: "snapshot", label: "Snapshot", icon: LayoutGrid, desc: "Live price, trading ranges, activity, capital structure and dividends" },
  { tab: "financials", label: "Financial statements", icon: FileSpreadsheet, desc: "Income statement, balance sheet, cash flow, valuation and ROE drivers" },
  { tab: "technicals", label: "Technicals", icon: Activity, desc: "Sentiment gauges, moving averages, Bollinger bands, RSI and MACD" },
  { tab: "forecasts", label: "Forecasts", icon: TrendingUp, desc: "12-month price range from a statistical model and an AI model" },
  { tab: "compare", label: "Compare with peers", icon: Scale, desc: "Side-by-side measures, ranked within the company's sector" },
  { tab: "ownership", label: "Ownership & control", icon: Network, desc: "Who owns it, which listed companies it controls, quarterly holder moves" },
  { tab: "info", label: "Company info", icon: Building2, desc: "Corporate details, board of directors and top shareholders" },
];
