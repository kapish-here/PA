import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startPwaUpdates } from "./pwaUpdate";
import "./index.css";

startPwaUpdates();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
