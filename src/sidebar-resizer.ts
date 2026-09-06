export const MIN_SIDEBAR_WIDTH = 88;
export const MIN_CONVERSATION_WIDTH = 420;
export const MAX_SIDEBAR_RATIO = 0.6;

const DRAWER_SELECTOR = "[data-testid='drawer-left']";
const SIDE_SELECTOR = "#side";
const RESIZER_ATTRIBUTE = "data-betterwapp-sidebar-resizer";
const DRAGGING_CLASS = "betterwapp-sidebar-dragging";
const KEYBOARD_STEP = 16;
const LARGE_KEYBOARD_STEP = 48;

export type SidebarWidthLimits = {
  min: number;
  max: number;
};

export type SidebarResizerOptions = {
  initialWidth: number | null;
  saveWidth: (width: number) => void | Promise<void>;
};

export type SidebarResizerController = {
  disconnect(): void;
};

type SavedInlineStyle = {
  value: string;
  priority: string;
};

type SavedElementStyles = {
  element: HTMLElement;
  flex: SavedInlineStyle;
  width: SavedInlineStyle;
};

export function getSidebarWidthLimits(availableWidth: number): SidebarWidthLimits {
  const safeAvailableWidth = Number.isFinite(availableWidth) ? Math.max(0, availableWidth) : 0;
  const ratioMaximum = safeAvailableWidth * MAX_SIDEBAR_RATIO;
  const conversationMaximum = safeAvailableWidth - MIN_CONVERSATION_WIDTH;
  return {
    min: MIN_SIDEBAR_WIDTH,
    max: Math.max(MIN_SIDEBAR_WIDTH, Math.floor(Math.min(ratioMaximum, conversationMaximum)))
  };
}

export function clampSidebarWidth(width: number, availableWidth: number): number {
  const limits = getSidebarWidthLimits(availableWidth);
  const safeWidth = Number.isFinite(width) ? Math.round(width) : limits.min;
  return Math.min(limits.max, Math.max(limits.min, safeWidth));
}

function findDrawer(root: HTMLElement): HTMLElement | null {
  if (root.matches(DRAWER_SELECTOR)) return root;
  return root.querySelector<HTMLElement>(DRAWER_SELECTOR);
}

function findVisibleSidebarPanel(root: HTMLElement): HTMLElement | null {
  const side = root.matches(SIDE_SELECTOR) ? root : root.querySelector<HTMLElement>(SIDE_SELECTOR);
  return side?.parentElement ?? null;
}

function directResizer(drawer: HTMLElement): HTMLDivElement | null {
  return [...drawer.children].find(
    (child): child is HTMLDivElement => child instanceof HTMLDivElement && child.hasAttribute(RESIZER_ATTRIBUTE)
  ) ?? null;
}

function saveInlineStyle(element: HTMLElement, property: string): SavedInlineStyle {
  return {
    value: element.style.getPropertyValue(property),
    priority: element.style.getPropertyPriority(property)
  };
}

function restoreInlineStyle(element: HTMLElement, property: string, saved: SavedInlineStyle): void {
  if (saved.value) element.style.setProperty(property, saved.value, saved.priority);
  else element.style.removeProperty(property);
}

export function initializeSidebarResizer(
  root: HTMLElement,
  options: SidebarResizerOptions
): SidebarResizerController {
  let preferredWidth = typeof options.initialWidth === "number" && Number.isFinite(options.initialWidth)
    ? Math.max(1, Math.round(options.initialWidth))
    : null;
  let drawer: HTMLElement | null = null;
  let sidebarPanel: HTMLElement | null = null;
  let handle: HTMLDivElement | null = null;
  let originalStyles: SavedElementStyles[] = [];
  let dragStartX = 0;
  let dragStartWidth = 0;
  let draggedWidth: number | null = null;
  let activePointerId: number | null = null;
  let dragging = false;
  let disconnected = false;

  const availableWidth = (): number => {
    const panel = sidebarPanel ?? drawer;
    if (!panel) return 0;
    const panelRect = panel.getBoundingClientRect();
    const parentRect = panel.parentElement?.getBoundingClientRect();
    const measured = parentRect ? parentRect.right - panelRect.left : window.innerWidth - panelRect.left;
    return measured > 0 ? measured : window.innerWidth;
  };

  const currentWidth = (): number => {
    const panel = sidebarPanel ?? drawer;
    if (!panel) return MIN_SIDEBAR_WIDTH;
    const measured = panel.getBoundingClientRect().width;
    if (measured > 0) return Math.round(measured);
    const styled = Number.parseFloat(panel.style.width);
    return Number.isFinite(styled) && styled > 0 ? Math.round(styled) : MIN_SIDEBAR_WIDTH;
  };

  const updateAria = (width: number): void => {
    if (!handle) return;
    const limits = getSidebarWidthLimits(availableWidth());
    handle.setAttribute("aria-valuemin", String(limits.min));
    handle.setAttribute("aria-valuemax", String(limits.max));
    handle.setAttribute("aria-valuenow", String(width));
    handle.setAttribute("aria-valuetext", `${width} pixels`);
  };

  const applyWidth = (width: number): number => {
    if (!drawer || !sidebarPanel) return MIN_SIDEBAR_WIDTH;
    const clamped = clampSidebarWidth(width, availableWidth());
    for (const element of [drawer, sidebarPanel]) {
      element.style.setProperty("flex", `0 0 ${clamped}px`, "important");
      element.style.setProperty("width", `${clamped}px`, "important");
      element.dataset.betterwappSidebarWidth = String(clamped);
    }
    updateAria(clamped);
    return clamped;
  };

  const persistWidth = (width: number): void => {
    try {
      void Promise.resolve(options.saveWidth(width)).catch(() => undefined);
    } catch {
      // A freshly reloaded extension can invalidate an older content script.
    }
  };

  const stopDragging = (): void => {
    if (!dragging) return;
    dragging = false;
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("pointerup", onPointerEnd, true);
    window.removeEventListener("pointercancel", onPointerEnd, true);
    document.documentElement.classList.remove(DRAGGING_CLASS);

    const pointerId = activePointerId;
    activePointerId = null;
    if (pointerId !== null && handle?.hasPointerCapture?.(pointerId)) {
      try {
        handle.releasePointerCapture(pointerId);
      } catch {
        // The browser may already have released capture during cancellation.
      }
    }

    if (draggedWidth !== null) {
      preferredWidth = draggedWidth;
      persistWidth(draggedWidth);
    }
    draggedWidth = null;
  };

  const onLostPointerCapture = (): void => {
    stopDragging();
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging) return;
    event.preventDefault();
    event.stopPropagation();
    draggedWidth = applyWidth(dragStartWidth + event.clientX - dragStartX);
  };

  const onPointerEnd = (event: PointerEvent): void => {
    if (!dragging) return;
    event.preventDefault();
    event.stopPropagation();
    stopDragging();
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault();
    event.stopPropagation();
    dragStartX = event.clientX;
    dragStartWidth = currentWidth();
    draggedWidth = null;
    activePointerId = Number.isFinite(event.pointerId) ? event.pointerId : null;
    dragging = true;
    document.documentElement.classList.add(DRAGGING_CLASS);
    if (activePointerId !== null) {
      try {
        handle?.setPointerCapture(activePointerId);
      } catch {
        // Window-level listeners remain as a fallback for older page contexts.
      }
    }
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerEnd, true);
    window.addEventListener("pointercancel", onPointerEnd, true);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const limits = getSidebarWidthLimits(availableWidth());
    const width = currentWidth();
    const step = event.shiftKey ? LARGE_KEYBOARD_STEP : KEYBOARD_STEP;
    let requested: number | null = null;

    if (event.key === "ArrowLeft") requested = width - step;
    else if (event.key === "ArrowRight") requested = width + step;
    else if (event.key === "Home") requested = limits.min;
    else if (event.key === "End") requested = limits.max;
    if (requested === null) return;

    event.preventDefault();
    event.stopPropagation();
    const applied = applyWidth(requested);
    if (applied === width) return;
    preferredWidth = applied;
    persistWidth(applied);
  };

  const restoreDrawer = (): void => {
    handle?.removeEventListener("pointerdown", onPointerDown);
    handle?.removeEventListener("keydown", onKeyDown);
    handle?.removeEventListener("lostpointercapture", onLostPointerCapture);
    handle?.remove();
    for (const saved of originalStyles) {
      restoreInlineStyle(saved.element, "flex", saved.flex);
      restoreInlineStyle(saved.element, "width", saved.width);
      delete saved.element.dataset.betterwappSidebarWidth;
    }
    drawer = null;
    sidebarPanel = null;
    handle = null;
    originalStyles = [];
  };

  const mount = (): void => {
    if (disconnected) return;
    const nextDrawer = findDrawer(root);
    const nextSidebarPanel = findVisibleSidebarPanel(root);
    if (!nextDrawer || !nextSidebarPanel) return;

    if (drawer !== nextDrawer || sidebarPanel !== nextSidebarPanel) {
      restoreDrawer();
      drawer = nextDrawer;
      sidebarPanel = nextSidebarPanel;
      originalStyles = [drawer, sidebarPanel].map((element) => ({
        element,
        flex: saveInlineStyle(element, "flex"),
        width: saveInlineStyle(element, "width")
      }));
    }

    handle = directResizer(drawer);
    if (!handle) {
      handle = document.createElement("div");
      handle.setAttribute(RESIZER_ATTRIBUTE, "");
      handle.className = "betterwapp-sidebar-resizer";
      handle.tabIndex = 0;
      handle.setAttribute("role", "separator");
      handle.setAttribute("aria-label", "Resize chat list");
      handle.setAttribute("aria-orientation", "vertical");
      handle.title = "Drag to resize the chat list";
      drawer.append(handle);
    }
    handle.removeEventListener("pointerdown", onPointerDown);
    handle.removeEventListener("keydown", onKeyDown);
    handle.removeEventListener("lostpointercapture", onLostPointerCapture);
    handle.addEventListener("pointerdown", onPointerDown);
    handle.addEventListener("keydown", onKeyDown);
    handle.addEventListener("lostpointercapture", onLostPointerCapture);

    if (preferredWidth !== null) applyWidth(preferredWidth);
    else updateAria(currentWidth());
  };

  const observer = new MutationObserver(() => {
    if (!drawer?.isConnected || !sidebarPanel?.isConnected || !handle?.isConnected) mount();
  });
  observer.observe(root, { childList: true, subtree: true });

  const onWindowResize = (): void => {
    if (!drawer?.isConnected || !sidebarPanel?.isConnected || !handle?.isConnected) {
      mount();
      return;
    }
    if (preferredWidth !== null) applyWidth(preferredWidth);
    else updateAria(currentWidth());
  };
  window.addEventListener("resize", onWindowResize);
  mount();

  return {
    disconnect(): void {
      if (disconnected) return;
      disconnected = true;
      observer.disconnect();
      window.removeEventListener("resize", onWindowResize);
      stopDragging();
      restoreDrawer();
    }
  };
}
