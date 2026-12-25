import { createRoot } from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import App from "./App";
import { applyTheme } from "./theme";
import "./index.css";

applyTheme();
createRoot(document.getElementById("root")).render(<TooltipProvider delayDuration={200}><App /></TooltipProvider>);
