/**
 * Change-blindness helper: flies a small "+1" badge from the clicked action
 * button straight into the target counter element and pops the target on arrival.
 * Automatically no-ops when prefers-reduced-motion is enabled or targets are absent.
 */
export function flyToCounter(
  sourceEl: HTMLElement | null,
  targetSelector: string,
  label = "+1"
): void {
  if (typeof window === "undefined" || !sourceEl) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const targetEl = document.querySelector(targetSelector) as HTMLElement | null;
  if (!targetEl) return;

  const from = sourceEl.getBoundingClientRect();
  const to = targetEl.getBoundingClientRect();
  if (from.width === 0 || to.width === 0) return;

  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const endX = to.left + to.width / 2;
  const endY = to.top + to.height / 2;

  const token = document.createElement("span");
  token.className = "fly-token";
  token.textContent = label;
  token.setAttribute("aria-hidden", "true");
  token.style.left = `${startX}px`;
  token.style.top = `${startY}px`;
  token.style.transform = "translate(-50%, -50%) scale(0.85)";
  token.style.opacity = "1";
  document.body.appendChild(token);

  const dx = endX - startX;
  const dy = endY - startY;
  const arcY = Math.min(dy * 0.4 - 36, -24);

  const anim = token.animate(
    [
      {
        transform: "translate(-50%, -50%) scale(0.85)",
        opacity: 1,
      },
      {
        transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${arcY}px)) scale(1.15)`,
        opacity: 1,
        offset: 0.45,
      },
      {
        transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.7)`,
        opacity: 0.2,
      },
    ],
    {
      duration: 380,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    }
  );

  anim.onfinish = () => {
    token.remove();
    targetEl.classList.remove("motion-pop");
    void targetEl.offsetWidth;
    targetEl.classList.add("motion-pop");
    window.setTimeout(() => targetEl.classList.remove("motion-pop"), 360);
  };
  anim.oncancel = () => token.remove();
}
