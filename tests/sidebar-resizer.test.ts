import {
  MIN_SIDEBAR_WIDTH,
  clampSidebarWidth,
  getSidebarWidthLimits,
  initializeSidebarResizer,
  type SidebarResizerController
} from "../src/sidebar-resizer";

type Fixture = {
  drawer: HTMLDivElement;
  middle: HTMLDivElement;
  panel: HTMLDivElement;
  root: HTMLDivElement;
  setWorkspaceWidth(width: number): void;
  wrapper: HTMLDivElement;
};

const controllers: SidebarResizerController[] = [];

function rect(left: number, width: number, height = 800): DOMRect {
  return {
    bottom: height,
    height,
    left,
    right: left + width,
    top: 0,
    width,
    x: left,
    y: 0,
    toJSON: () => ({})
  };
}

function installDrawerGeometry(drawer: HTMLDivElement, nativeWidth = 300): void {
  drawer.getBoundingClientRect = () => {
    const styledWidth = Number.parseFloat(drawer.style.width);
    return rect(64, Number.isFinite(styledWidth) ? styledWidth : nativeWidth);
  };
}

function fixture(nativeWidth = 300, availableWidth = 1000): Fixture {
  const root = document.createElement("div");
  const wrapper = document.createElement("div");
  const overlay = document.createElement("div");
  const drawer = document.createElement("div");
  const middle = document.createElement("div");
  const panel = document.createElement("div");
  const side = document.createElement("div");
  const mainPanel = document.createElement("div");
  const main = document.createElement("div");
  let workspaceWidth = availableWidth;

  drawer.dataset.testid = "drawer-left";
  middle.dataset.testid = "drawer-middle";
  side.id = "side";
  main.id = "main";
  installDrawerGeometry(drawer, nativeWidth);
  installDrawerGeometry(panel, nativeWidth);
  wrapper.getBoundingClientRect = () => rect(0, 64 + workspaceWidth);
  overlay.getBoundingClientRect = () => rect(0, 64 + workspaceWidth);
  overlay.append(drawer, middle);
  panel.append(side);
  mainPanel.append(main);
  wrapper.append(overlay, panel, mainPanel);
  root.append(wrapper);
  document.body.append(root);

  return {
    drawer,
    middle,
    panel,
    root,
    wrapper,
    setWorkspaceWidth(width: number): void {
      workspaceWidth = width;
    }
  };
}

function start(root: HTMLElement, initialWidth: number | null, saveWidth = vi.fn()): SidebarResizerController {
  const controller = initializeSidebarResizer(root, { initialWidth, saveWidth });
  controllers.push(controller);
  return controller;
}

function handle(root: ParentNode): HTMLDivElement {
  return root.querySelector<HTMLDivElement>("[data-betterwapp-sidebar-resizer]")!;
}

function pointer(type: string, clientX: number): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, button: 0, cancelable: true, clientX });
  Object.defineProperty(event, "isPrimary", { value: true });
  Object.defineProperty(event, "pointerId", { value: 7 });
  return event;
}

afterEach(() => {
  controllers.splice(0).forEach((controller) => controller.disconnect());
  document.body.replaceChildren();
  document.documentElement.classList.remove("betterwapp-sidebar-dragging");
});

describe("sidebar width limits", () => {
  it("uses 60% when that is narrower than the conversation allowance", () => {
    expect(getSidebarWidthLimits(1000)).toEqual({ min: 88, max: 580 });
  });

  it("keeps the minimum width when the viewport cannot fit both panels", () => {
    expect(getSidebarWidthLimits(480)).toEqual({ min: 88, max: 88 });
  });

  it("clamps and rounds requested widths", () => {
    expect(clampSidebarWidth(12, 1000)).toBe(MIN_SIDEBAR_WIDTH);
    expect(clampSidebarWidth(410.6, 1000)).toBe(411);
    expect(clampSidebarWidth(900, 1000)).toBe(580);
  });
});

describe("sidebar resizer", () => {
  it("mounts one accessible divider without overriding an unsaved native width", async () => {
    const view = fixture();
    start(view.root, null);

    const divider = handle(view.root);
    expect(divider.getAttribute("role")).toBe("separator");
    expect(divider.getAttribute("aria-orientation")).toBe("vertical");
    expect(divider.getAttribute("aria-valuemin")).toBe("88");
    expect(divider.getAttribute("aria-valuemax")).toBe("580");
    expect(divider.getAttribute("aria-valuenow")).toBe("300");
    expect(view.drawer.style.width).toBe("");
    expect(view.panel.style.width).toBe("");

    view.drawer.append(document.createElement("span"));
    await Promise.resolve();
    expect(view.root.querySelectorAll("[data-betterwapp-sidebar-resizer]")).toHaveLength(1);
  });

  it("drags within the limits and saves only when the drag ends", () => {
    const saveWidth = vi.fn();
    const view = fixture();
    start(view.root, null, saveWidth);
    const divider = handle(view.root);
    divider.setPointerCapture = vi.fn();
    divider.hasPointerCapture = vi.fn(() => true);
    divider.releasePointerCapture = vi.fn();

    divider.dispatchEvent(pointer("pointerdown", 364));
    expect(divider.setPointerCapture).toHaveBeenCalledWith(7);
    window.dispatchEvent(pointer("pointermove", 1364));
    expect(view.drawer.style.width).toBe("580px");
    expect(view.panel.style.width).toBe("580px");
    expect(saveWidth).not.toHaveBeenCalled();
    expect(document.documentElement.classList.contains("betterwapp-sidebar-dragging")).toBe(true);

    window.dispatchEvent(pointer("pointerup", 1364));
    expect(saveWidth).toHaveBeenCalledOnce();
    expect(saveWidth).toHaveBeenCalledWith(580);
    expect(divider.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(document.documentElement.classList.contains("betterwapp-sidebar-dragging")).toBe(false);

    divider.dispatchEvent(pointer("pointerdown", 644));
    window.dispatchEvent(pointer("pointermove", -500));
    window.dispatchEvent(pointer("pointercancel", -500));
    expect(view.drawer.style.width).toBe("88px");
    expect(view.panel.style.width).toBe("88px");
    expect(saveWidth).toHaveBeenLastCalledWith(88);
  });

  it("supports arrow, shifted arrow, Home, and End keyboard controls", () => {
    const saveWidth = vi.fn();
    const view = fixture();
    start(view.root, null, saveWidth);
    const divider = handle(view.root);

    divider.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "ArrowRight" }));
    expect(view.drawer.style.width).toBe("316px");
    expect(view.panel.style.width).toBe("316px");
    divider.dispatchEvent(new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "ArrowRight",
      shiftKey: true
    }));
    expect(view.drawer.style.width).toBe("364px");
    divider.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Home" }));
    expect(view.drawer.style.width).toBe("88px");
    divider.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "End" }));
    expect(view.drawer.style.width).toBe("580px");
    expect(view.panel.style.width).toBe("580px");
    expect(divider.getAttribute("aria-valuenow")).toBe("580");
    expect(saveWidth.mock.calls.map(([width]) => width)).toEqual([316, 364, 88, 580]);
  });

  it("reclamps without overwriting the preferred width when the window changes", () => {
    const saveWidth = vi.fn();
    const view = fixture();
    start(view.root, 600, saveWidth);
    expect(view.drawer.style.width).toBe("580px");
    expect(view.panel.style.width).toBe("580px");

    view.setWorkspaceWidth(2000);
    window.dispatchEvent(new Event("resize"));
    expect(view.drawer.style.width).toBe("600px");
    expect(view.panel.style.width).toBe("600px");
    expect(saveWidth).not.toHaveBeenCalled();
  });

  it("restores a saved width after WhatsApp replaces the drawer", async () => {
    const view = fixture();
    start(view.root, 420);
    const replacement = document.createElement("div");
    const replacementPanel = document.createElement("div");
    const replacementSide = document.createElement("div");
    replacement.dataset.testid = "drawer-left";
    replacementSide.id = "side";
    replacementPanel.append(replacementSide);
    installDrawerGeometry(replacement);
    installDrawerGeometry(replacementPanel);

    view.drawer.replaceWith(replacement);
    view.panel.replaceWith(replacementPanel);
    await vi.waitFor(() => {
      expect(replacement.style.width).toBe("420px");
      expect(replacementPanel.style.width).toBe("420px");
      expect(replacement.querySelectorAll("[data-betterwapp-sidebar-resizer]")).toHaveLength(1);
    });
    expect(view.root.querySelectorAll("[data-betterwapp-sidebar-resizer]")).toHaveLength(1);
  });

  it("removes the divider and restores native inline sizing when disconnected", () => {
    const view = fixture();
    view.drawer.style.setProperty("flex", "0 0 30%");
    view.panel.style.setProperty("flex", "0 0 30%");
    const controller = start(view.root, 420);
    expect(view.drawer.style.width).toBe("420px");
    expect(view.panel.style.width).toBe("420px");

    controller.disconnect();
    expect(view.drawer.style.flex).toBe("0 0 30%");
    expect(view.drawer.style.width).toBe("");
    expect(view.panel.style.flex).toBe("0 0 30%");
    expect(view.panel.style.width).toBe("");
    expect(handle(view.root)).toBeNull();
  });
});
