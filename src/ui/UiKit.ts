import type { Grade } from "../scoring/Grades";
import { gradeLabel, gradeSymbol } from "../scoring/Grades";
import type { ControlChannel } from "../claw/JointController";
import { deg } from "../core/Utils";
import type { KeybindMap } from "../core/Settings";
import { formatKeyCode } from "../core/Settings";

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const append = <T extends HTMLElement>(parent: HTMLElement, ...children: T[]): T[] => {
  for (const child of children) parent.appendChild(child);
  return children;
};

export const button = (
  label: string,
  className = "btn",
  onClick?: () => void,
): HTMLButtonElement => {
  const node = el("button", className, label);
  node.type = "button";
  if (onClick) node.addEventListener("click", onClick);
  return node;
};

export const iconButton = (icon: string, title: string, onClick?: () => void): HTMLButtonElement => {
  const node = button(icon, "icon-btn", onClick);
  node.title = title;
  node.setAttribute("aria-label", title);
  return node;
};

export const keycap = (text: string): HTMLElement => {
  const node = el("span", "keycap", text);
  return node;
};

export const gradeBadge = (grade: Grade | null, withLabel = false): HTMLElement => {
  const cls = grade ? `grade-${grade}` : "grade-none";
  const node = el("span", `grade-badge ${cls}`, grade ? gradeSymbol(grade) : "–");
  node.title = gradeLabel(grade);
  if (withLabel) {
    const wrapper = el("span", "row");
    wrapper.style.gap = "6px";
    wrapper.append(node, el("span", "small muted", gradeLabel(grade)));
    return wrapper;
  }
  return node;
};

export const formatChannelValue = (channel: ControlChannel): string => {
  if (channel.kind === "telescope") return `${channel.value.toFixed(2)} м`;
  return `${Math.round(deg(channel.value))}°`;
};

export const formatChannelRange = (channel: ControlChannel): string => {
  if (channel.kind === "telescope") return `${channel.min.toFixed(1)}–${channel.max.toFixed(1)} м`;
  return `${Math.round(deg(channel.min))}…${Math.round(deg(channel.max))}°`;
};

export const keyForAction = (keybinds: KeybindMap, action: string): string =>
  formatKeyCode(keybinds[action] ?? "");

export const clearNode = (node: HTMLElement): void => {
  while (node.firstChild) node.removeChild(node.firstChild);
};

export const makeSection = (title: string): { root: HTMLElement; body: HTMLElement } => {
  const root = el("section", "catalog-section");
  root.append(el("div", "catalog-label", title));
  const body = el("div");
  root.append(body);
  return { root, body };
};

export const sliderRow = (
  label: string,
  valueText: string,
  input: HTMLInputElement,
): HTMLElement => {
  const row = el("div", "prop-row");
  const labelNode = el("label");
  labelNode.append(el("span", "", label), el("b", "", valueText));
  row.append(labelNode, input);
  return row;
};

export const makeRange = (
  min: number,
  max: number,
  step: number,
  value: number,
): HTMLInputElement => {
  const input = el("input");
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  return input;
};

export const nearest = (value: number, step: number): number => Math.round(value / step) * step;
