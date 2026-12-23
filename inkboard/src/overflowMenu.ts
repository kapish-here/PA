type OverflowHandlers = {
  drawToShape: boolean;
  onDrawToShape: () => void;
  onTextToCode: () => void;
  onWireframeToCode: () => void;
  onAiSettings: () => void;
};

function menuButton(label: string, shortcut: string | null, testId: string, onSelect: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "dropdown-menu-item ink-overflow-item";
  button.dataset.testid = testId;
  const text = document.createElement("div");
  text.className = "dropdown-menu-item__text";
  text.textContent = label;
  button.append(text);
  if (shortcut) {
    const hint = document.createElement("div");
    hint.className = "dropdown-menu-item__shortcut";
    hint.textContent = shortcut;
    button.append(hint);
  }
  let handledByPointer = false;
  const activate = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    onSelect();
    document.querySelector<HTMLElement>(".App-toolbar__extra-tools-trigger")?.click();
  };
  button.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    handledByPointer = true;
    activate(event);
  });
  button.addEventListener("click", (event) => {
    if (handledByPointer) {
      handledByPointer = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    activate(event);
  });
  return button;
}

function inject(dropdown: HTMLElement, handlers: OverflowHandlers) {
  if (dropdown.dataset.inkOverflow === "1") {
    const toggle = dropdown.querySelector<HTMLElement>("[data-testid='overflow-draw-to-shape'] .dropdown-menu-item__text");
    const label = handlers.drawToShape ? "Draw to shape on" : "Draw to shape";
    if (toggle && toggle.textContent !== label) {
      toggle.textContent = label;
    }
    return;
  }
  dropdown.dataset.inkOverflow = "1";

  const laser = dropdown.querySelector("[data-testid='toolbar-laser']");
  const drawItem = menuButton(
    handlers.drawToShape ? "Draw to shape on" : "Draw to shape",
    "Shift+X",
    "overflow-draw-to-shape",
    handlers.onDrawToShape,
  );
  if (laser) {
    laser.before(drawItem);
  } else {
    dropdown.prepend(drawItem);
  }

  const generateHeading = [...dropdown.querySelectorAll("div")].find((node) => node.textContent === "Generate");
  const extras = document.createElement("div");
  extras.className = "ink-overflow-generate";
  if (!dropdown.textContent?.includes("Wireframe to code")) {
    extras.append(
      menuButton("Wireframe to code", null, "overflow-wireframe", handlers.onWireframeToCode),
    );
  }
  extras.append(
    menuButton("Text to code", null, "overflow-text-to-code", handlers.onTextToCode),
    menuButton("AI Settings", null, "overflow-ai-settings", handlers.onAiSettings),
  );
  if (generateHeading) {
    generateHeading.after(extras);
  } else {
    dropdown.append(extras);
  }
}

export function installOverflowMenu(getHandlers: () => OverflowHandlers): () => void {
  const sync = () => {
    const dropdown = document.querySelector<HTMLElement>(".App-toolbar__extra-tools-dropdown");
    if (dropdown) {
      inject(dropdown, getHandlers());
    }
  };
  let syncing = false;
  const observer = new MutationObserver(() => {
    if (syncing) {
      return;
    }
    syncing = true;
    try {
      sync();
    } finally {
      syncing = false;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  sync();
  return () => observer.disconnect();
}
