import "@fontsource-variable/inter";
import "@fontsource-variable/lora";
import "./design/tokens.css";
import "./design/system.css";
import "./design/layout.css";
import "./i18n";
import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import * as Tooltip from "@radix-ui/react-tooltip";
import { AlertCircle } from "lucide-react";
import { Button, Empty } from "./design/ui";
import App from "./App";
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="welcome">
        <Empty
          icon={AlertCircle}
          title="VB Diary couldn’t open this screen"
          description="Reload VB Diary to try again."
        >
          <Button onClick={() => location.reload()}>Reload VB Diary</Button>
        </Empty>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <Tooltip.Provider delayDuration={350}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Tooltip.Provider>
  </Boundary>,
);
