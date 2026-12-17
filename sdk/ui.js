// SPDX-License-Identifier: MIT (see sdk/LICENSE).
// shadcn/ui on Shed. Claude artifacts often import components from "@/components/ui/...", which only exist
// inside Claude. Shed maps those imports here, so the artifact runs unchanged: the same names and props,
// styled with Tailwind like the originals. Not every corner of every component, but the parts artifacts use.
import React from 'react';

const h = React.createElement;
const { createContext, useContext, useState, useEffect, useRef, useId, forwardRef, Children, cloneElement, isValidElement } = React;

export function cn(...args) {
  const out = [];
  const add = (a) => {
    if (!a) return;
    if (typeof a === 'string' || typeof a === 'number') out.push(String(a));
    else if (Array.isArray(a)) a.forEach(add);
    else if (typeof a === 'object') for (const k in a) if (a[k]) out.push(k);
  };
  args.forEach(add);
  return out.join(' ');
}

// cva-style variants: variants(base, { variant: { default: '...', ... }, size: {...} }, defaults)
function variants(base, map, defaults) {
  return (props = {}) => cn(base, ...Object.keys(map).map((k) => map[k][props[k] ?? defaults[k]]), props.className);
}

// <X asChild><a/></X>: the child gets X's props instead of being wrapped.
function Slot({ children, ...props }) {
  const child = Children.only(children);
  if (!isValidElement(child)) return null;
  const merged = { ...props, ...child.props, className: cn(props.className, child.props.className) };
  for (const k of Object.keys(props)) {
    if (/^on[A-Z]/.test(k) && typeof child.props[k] === 'function') merged[k] = (...a) => { child.props[k](...a); props[k](...a); };
  }
  return cloneElement(child, merged);
}
const pick = (asChild, tag) => (asChild ? Slot : tag);

function useControllable(value, defaultValue, onChange) {
  const [inner, setInner] = useState(defaultValue);
  const controlled = value !== undefined;
  const cur = controlled ? value : inner;
  const set = (v) => { const next = typeof v === 'function' ? v(cur) : v; if (!controlled) setInner(next); onChange?.(next); };
  return [cur, set];
}

// Closes a popup on a click outside it, or Escape.
function useDismiss(open, setOpen, ...refs) {
  useEffect(() => {
    if (!open) return;
    const click = (e) => { if (!refs.some((r) => r.current && r.current.contains(e.target))) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', key); };
  }, [open]);
}

const simple = (tag, base, name) => {
  const C = forwardRef(({ className, asChild, ...p }, ref) => h(pick(asChild, tag), { ref, className: cn(base, className), ...p }));
  C.displayName = name;
  return C;
};

// ---- button
export const buttonVariants = variants(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variant: {
      default: 'bg-slate-900 text-white shadow hover:bg-slate-800',
      destructive: 'bg-red-600 text-white shadow-sm hover:bg-red-700',
      outline: 'border border-slate-200 bg-white shadow-sm hover:bg-slate-100 hover:text-slate-900',
      secondary: 'bg-slate-100 text-slate-900 shadow-sm hover:bg-slate-200',
      ghost: 'hover:bg-slate-100 hover:text-slate-900',
      link: 'text-slate-900 underline-offset-4 hover:underline',
    },
    size: { default: 'h-9 px-4 py-2', sm: 'h-8 rounded-md px-3 text-xs', lg: 'h-10 rounded-md px-8', icon: 'h-9 w-9' },
  },
  { variant: 'default', size: 'default' },
);
export const Button = forwardRef(({ className, variant, size, asChild, ...p }, ref) => h(pick(asChild, 'button'), { ref, className: buttonVariants({ variant, size, className }), ...p }));

// ---- card
export const Card = simple('div', 'rounded-xl border border-slate-200 bg-white text-slate-950 shadow', 'Card');
export const CardHeader = simple('div', 'flex flex-col space-y-1.5 p-6', 'CardHeader');
export const CardTitle = simple('div', 'font-semibold leading-none tracking-tight', 'CardTitle');
export const CardDescription = simple('div', 'text-sm text-slate-500', 'CardDescription');
export const CardContent = simple('div', 'p-6 pt-0', 'CardContent');
export const CardFooter = simple('div', 'flex items-center p-6 pt-0', 'CardFooter');
export const CardAction = simple('div', 'ml-auto', 'CardAction');

// ---- form fields
const field = 'flex w-full rounded-md border border-slate-200 bg-transparent px-3 py-1 text-base shadow-sm transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm';
export const Input = forwardRef(({ className, type, ...p }, ref) => h('input', { ref, type, className: cn(field, 'h-9 file:border-0 file:bg-transparent file:text-sm file:font-medium', className), ...p }));
export const Textarea = forwardRef(({ className, ...p }, ref) => h('textarea', { ref, className: cn(field, 'min-h-[60px] py-2', className), ...p }));
export const Label = simple('label', 'text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70', 'Label');

// ---- badge, alert, separator, progress, skeleton
export const badgeVariants = variants('inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors', {
  variant: {
    default: 'border-transparent bg-slate-900 text-white shadow',
    secondary: 'border-transparent bg-slate-100 text-slate-900',
    destructive: 'border-transparent bg-red-600 text-white shadow',
    outline: 'text-slate-950 border-slate-200',
  },
}, { variant: 'default' });
export const Badge = ({ className, variant, ...p }) => h('div', { className: badgeVariants({ variant, className }), ...p });

const alertV = variants('relative w-full rounded-lg border px-4 py-3 text-sm [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg~*]:pl-7', {
  variant: { default: 'bg-white text-slate-950 border-slate-200', destructive: 'border-red-500/50 text-red-600 [&>svg]:text-red-600' },
}, { variant: 'default' });
export const Alert = forwardRef(({ className, variant, ...p }, ref) => h('div', { ref, role: 'alert', className: alertV({ variant, className }), ...p }));
export const AlertTitle = simple('h5', 'mb-1 font-medium leading-none tracking-tight', 'AlertTitle');
export const AlertDescription = simple('div', 'text-sm [&_p]:leading-relaxed', 'AlertDescription');

export const Separator = ({ className, orientation = 'horizontal', decorative, ...p }) =>
  h('div', { role: decorative ? 'none' : 'separator', className: cn('shrink-0 bg-slate-200', orientation === 'horizontal' ? 'h-[1px] w-full' : 'h-full w-[1px]', className), ...p });
export const Progress = ({ className, value = 0, indicatorClassName, ...p }) =>
  h('div', { role: 'progressbar', 'aria-valuenow': value, className: cn('relative h-2 w-full overflow-hidden rounded-full bg-slate-900/20', className), ...p },
    h('div', { className: cn('h-full bg-slate-900 transition-all', indicatorClassName), style: { width: `${Math.max(0, Math.min(100, value || 0))}%` } }));
export const Skeleton = ({ className, ...p }) => h('div', { className: cn('animate-pulse rounded-md bg-slate-900/10', className), ...p });

// ---- checkbox, switch, slider, toggle
export const Checkbox = forwardRef(({ className, checked, defaultChecked, onCheckedChange, disabled, id, ...p }, ref) => {
  const [on, set] = useControllable(checked, !!defaultChecked, onCheckedChange);
  return h('button', { ref, id, type: 'button', role: 'checkbox', 'aria-checked': !!on, 'data-state': on ? 'checked' : 'unchecked', disabled, onClick: () => set(!on),
    className: cn('peer inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-slate-900 shadow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50', on && 'bg-slate-900 text-white', className), ...p },
  on ? h('svg', { viewBox: '0 0 24 24', width: 12, height: 12, fill: 'none', stroke: 'currentColor', strokeWidth: 3 }, h('path', { d: 'M20 6 9 17l-5-5' })) : null);
});
export const Switch = forwardRef(({ className, checked, defaultChecked, onCheckedChange, disabled, id, ...p }, ref) => {
  const [on, set] = useControllable(checked, !!defaultChecked, onCheckedChange);
  return h('button', { ref, id, type: 'button', role: 'switch', 'aria-checked': !!on, 'data-state': on ? 'checked' : 'unchecked', disabled, onClick: () => set(!on),
    className: cn('peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50', on ? 'bg-slate-900' : 'bg-slate-200', className), ...p },
  h('span', { className: cn('pointer-events-none block h-4 w-4 rounded-full bg-white shadow-lg ring-0 transition-transform', on ? 'translate-x-4' : 'translate-x-0') }));
});
export const Slider = ({ className, value, defaultValue = [0], onValueChange, onValueCommit, min = 0, max = 100, step = 1, disabled, ...p }) => {
  const [v, set] = useControllable(value, defaultValue, onValueChange);
  return h('input', { type: 'range', min, max, step, disabled, value: (v || [min])[0], onChange: (e) => set([Number(e.target.value)]), onMouseUp: () => onValueCommit?.(v), onTouchEnd: () => onValueCommit?.(v),
    className: cn('w-full cursor-pointer accent-slate-900', className), ...p });
};
export const toggleVariants = variants('inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-slate-100 data-[state=on]:text-slate-900', {
  variant: { default: 'bg-transparent', outline: 'border border-slate-200 bg-transparent shadow-sm' },
  size: { default: 'h-9 px-3', sm: 'h-8 px-2', lg: 'h-10 px-3' },
}, { variant: 'default', size: 'default' });
export const Toggle = ({ className, variant, size, pressed, defaultPressed, onPressedChange, ...p }) => {
  const [on, set] = useControllable(pressed, !!defaultPressed, onPressedChange);
  return h('button', { type: 'button', 'aria-pressed': !!on, 'data-state': on ? 'on' : 'off', onClick: () => set(!on), className: toggleVariants({ variant, size, className }), ...p });
};
const ToggleGroupCtx = createContext(null);
export const ToggleGroup = ({ type = 'single', value, defaultValue, onValueChange, className, variant, size, children, ...p }) => {
  const [v, set] = useControllable(value, defaultValue ?? (type === 'multiple' ? [] : ''), onValueChange);
  return h(ToggleGroupCtx.Provider, { value: { type, v, set, variant, size } }, h('div', { role: 'group', className: cn('flex items-center justify-center gap-1', className), ...p }, children));
};
export const ToggleGroupItem = ({ value, className, children, ...p }) => {
  const g = useContext(ToggleGroupCtx);
  const on = g.type === 'multiple' ? (g.v || []).includes(value) : g.v === value;
  const click = () => g.set(g.type === 'multiple' ? (on ? g.v.filter((x) => x !== value) : [...(g.v || []), value]) : on ? '' : value);
  return h('button', { type: 'button', 'data-state': on ? 'on' : 'off', 'aria-pressed': on, onClick: click, className: toggleVariants({ variant: g.variant, size: g.size, className }), ...p }, children);
};

// ---- radio group
const RadioCtx = createContext(null);
export const RadioGroup = ({ value, defaultValue, onValueChange, className, children, disabled, ...p }) => {
  const [v, set] = useControllable(value, defaultValue, onValueChange);
  return h(RadioCtx.Provider, { value: { v, set, disabled } }, h('div', { role: 'radiogroup', className: cn('grid gap-2', className), ...p }, children));
};
export const RadioGroupItem = forwardRef(({ value, className, id, disabled, ...p }, ref) => {
  const g = useContext(RadioCtx);
  const on = g.v === value;
  return h('button', { ref, id, type: 'button', role: 'radio', 'aria-checked': on, 'data-state': on ? 'checked' : 'unchecked', disabled: disabled || g.disabled, onClick: () => g.set(value),
    className: cn('aspect-square h-4 w-4 rounded-full border border-slate-900 text-slate-900 shadow focus:outline-none focus-visible:ring-1 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center justify-center', className), ...p },
  on ? h('span', { className: 'h-2 w-2 rounded-full bg-slate-900' }) : null);
});

// ---- tabs
const TabsCtx = createContext(null);
export const Tabs = ({ value, defaultValue, onValueChange, className, children, ...p }) => {
  const [v, set] = useControllable(value, defaultValue, onValueChange);
  return h(TabsCtx.Provider, { value: { v, set } }, h('div', { className, ...p }, children));
};
export const TabsList = simple('div', 'inline-flex h-9 items-center justify-center rounded-lg bg-slate-100 p-1 text-slate-500', 'TabsList');
export const TabsTrigger = ({ value, className, children, disabled, ...p }) => {
  const t = useContext(TabsCtx);
  const on = t.v === value;
  return h('button', { type: 'button', role: 'tab', 'aria-selected': on, 'data-state': on ? 'active' : 'inactive', disabled, onClick: () => t.set(value),
    className: cn('inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50', on && 'bg-white text-slate-950 shadow', className), ...p }, children);
};
export const TabsContent = ({ value, className, children, forceMount, ...p }) => {
  const t = useContext(TabsCtx);
  if (t.v !== value && !forceMount) return null;
  return h('div', { role: 'tabpanel', 'data-state': t.v === value ? 'active' : 'inactive', hidden: t.v !== value, className: cn('mt-2 focus-visible:outline-none', className), ...p }, children);
};

// ---- select
const SelectCtx = createContext(null);
export const Select = ({ value, defaultValue, onValueChange, open, defaultOpen, onOpenChange, disabled, children }) => {
  const [v, set] = useControllable(value, defaultValue, onValueChange);
  const [isOpen, setOpen] = useControllable(open, !!defaultOpen, onOpenChange);
  const [labels, setLabels] = useState({});
  const root = useRef(null);
  useDismiss(isOpen, setOpen, root);
  const register = (val, label) => setLabels((l) => (l[val] === label ? l : { ...l, [val]: label }));
  return h(SelectCtx.Provider, { value: { v, set, isOpen, setOpen, labels, register, disabled } }, h('div', { ref: root, className: 'relative' }, children));
};
export const SelectTrigger = forwardRef(({ className, children, ...p }, ref) => {
  const s = useContext(SelectCtx);
  return h('button', { ref, type: 'button', role: 'combobox', 'aria-expanded': s.isOpen, disabled: s.disabled, onClick: () => s.setOpen(!s.isOpen),
    className: cn('flex h-9 w-full items-center justify-between whitespace-nowrap rounded-md border border-slate-200 bg-transparent px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1', className), ...p },
  children, h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, className: 'opacity-50' }, h('path', { d: 'm6 9 6 6 6-6' })));
});
export const SelectValue = ({ placeholder, className }) => {
  const s = useContext(SelectCtx);
  const has = s.v !== undefined && s.v !== null && s.v !== '';
  return h('span', { className: cn(!has && 'text-slate-400', className) }, has ? (s.labels[s.v] ?? s.v) : placeholder);
};
export const SelectContent = ({ className, children, position, ...p }) => {
  const s = useContext(SelectCtx);
  // Rendered even when closed (hidden), so items can tell SelectValue their labels.
  return h('div', { role: 'listbox', hidden: !s.isOpen, className: cn('absolute z-50 mt-1 max-h-72 w-full min-w-[8rem] overflow-auto rounded-md border border-slate-200 bg-white p-1 text-slate-950 shadow-md', className), ...p }, children);
};
const textOf = (n) => (typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(textOf).join('') : isValidElement(n) ? textOf(n.props.children) : '');
export const SelectItem = ({ value, className, children, disabled, ...p }) => {
  const s = useContext(SelectCtx);
  const label = textOf(children);
  useEffect(() => { s.register(value, label); }, [value, label]);
  const on = s.v === value;
  return h('div', { role: 'option', 'aria-selected': on, 'data-disabled': disabled ? '' : undefined, onClick: () => { if (disabled) return; s.set(value); s.setOpen(false); },
    className: cn('relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-2 pr-8 text-sm outline-none hover:bg-slate-100', disabled && 'pointer-events-none opacity-50', className), ...p },
  children, on ? h('span', { className: 'absolute right-2 text-xs' }, '✓') : null);
};
export const SelectGroup = (p) => h('div', p);
export const SelectLabel = simple('div', 'px-2 py-1.5 text-sm font-semibold', 'SelectLabel');
export const SelectSeparator = simple('div', '-mx-1 my-1 h-px bg-slate-100', 'SelectSeparator');

// ---- dialogs and sheets
function makeModal(name, panelClass) {
  const Ctx = createContext(null);
  const Root = ({ open, defaultOpen, onOpenChange, children }) => {
    const [o, set] = useControllable(open, !!defaultOpen, onOpenChange);
    return h(Ctx.Provider, { value: { o, set } }, children);
  };
  const Trigger = ({ asChild, onClick, ...p }) => { const c = useContext(Ctx); return h(pick(asChild, 'button'), { type: asChild ? undefined : 'button', onClick: (e) => { onClick?.(e); c.set(true); }, ...p }); };
  const Close = ({ asChild, onClick, ...p }) => { const c = useContext(Ctx); return h(pick(asChild, 'button'), { type: asChild ? undefined : 'button', onClick: (e) => { onClick?.(e); c.set(false); }, ...p }); };
  const Content = ({ className, children, side = 'right', ...p }) => {
    const c = useContext(Ctx);
    useEffect(() => {
      if (!c.o) return;
      const key = (e) => { if (e.key === 'Escape') c.set(false); };
      document.addEventListener('keydown', key);
      return () => document.removeEventListener('keydown', key);
    }, [c.o]);
    if (!c.o) return null;
    return h('div', { className: 'fixed inset-0 z-50' },
      h('div', { className: 'fixed inset-0 bg-black/80', onClick: () => c.set(false) }),
      h('div', { role: 'dialog', 'aria-modal': true, className: cn(panelClass(side), className), ...p }, children,
        h('button', { type: 'button', 'aria-label': 'Close', onClick: () => c.set(false), className: 'absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100' }, '✕')));
  };
  return { Root, Trigger, Close, Content, Ctx, name };
}
const dialog = makeModal('Dialog', () => 'fixed left-1/2 top-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 border border-slate-200 bg-white p-6 shadow-lg sm:rounded-lg max-h-[90vh] overflow-auto');
export const Dialog = dialog.Root;
export const DialogTrigger = dialog.Trigger;
export const DialogClose = dialog.Close;
export const DialogContent = dialog.Content;
export const DialogPortal = ({ children }) => children;
export const DialogOverlay = () => null;
export const DialogHeader = simple('div', 'flex flex-col space-y-1.5 text-center sm:text-left', 'DialogHeader');
export const DialogFooter = simple('div', 'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', 'DialogFooter');
export const DialogTitle = simple('h2', 'text-lg font-semibold leading-none tracking-tight', 'DialogTitle');
export const DialogDescription = simple('p', 'text-sm text-slate-500', 'DialogDescription');

export const AlertDialog = dialog.Root;
export const AlertDialogTrigger = dialog.Trigger;
export const AlertDialogContent = dialog.Content;
export const AlertDialogHeader = DialogHeader;
export const AlertDialogFooter = DialogFooter;
export const AlertDialogTitle = DialogTitle;
export const AlertDialogDescription = DialogDescription;
export const AlertDialogAction = ({ className, onClick, ...p }) => { const c = useContext(dialog.Ctx); return h('button', { type: 'button', className: buttonVariants({ className }), onClick: (e) => { onClick?.(e); c.set(false); }, ...p }); };
export const AlertDialogCancel = ({ className, onClick, ...p }) => { const c = useContext(dialog.Ctx); return h('button', { type: 'button', className: buttonVariants({ variant: 'outline', className: cn('mt-2 sm:mt-0', className) }), onClick: (e) => { onClick?.(e); c.set(false); }, ...p }); };

const sheet = makeModal('Sheet', (side) => cn('fixed z-50 gap-4 bg-white p-6 shadow-lg overflow-auto',
  { right: 'inset-y-0 right-0 h-full w-3/4 border-l sm:max-w-sm', left: 'inset-y-0 left-0 h-full w-3/4 border-r sm:max-w-sm', top: 'inset-x-0 top-0 border-b', bottom: 'inset-x-0 bottom-0 border-t' }[side]));
export const Sheet = sheet.Root;
export const SheetTrigger = sheet.Trigger;
export const SheetClose = sheet.Close;
export const SheetContent = sheet.Content;
export const SheetHeader = simple('div', 'flex flex-col space-y-2 text-center sm:text-left', 'SheetHeader');
export const SheetFooter = DialogFooter;
export const SheetTitle = simple('h2', 'text-lg font-semibold text-slate-950', 'SheetTitle');
export const SheetDescription = DialogDescription;

// ---- popups anchored to a trigger: popover, dropdown menu, hover card, tooltip
function makePopup(hover = false) {
  const Ctx = createContext(null);
  const Root = ({ open, defaultOpen, onOpenChange, children }) => {
    const [o, set] = useControllable(open, !!defaultOpen, onOpenChange);
    const ref = useRef(null);
    useDismiss(o, set, ref);
    const events = hover ? { onMouseEnter: () => set(true), onMouseLeave: () => set(false), onFocus: () => set(true), onBlur: () => set(false) } : {};
    return h(Ctx.Provider, { value: { o, set } }, h('span', { ref, className: 'relative inline-block', ...events }, children));
  };
  const Trigger = ({ asChild, onClick, ...p }) => { const c = useContext(Ctx); return h(pick(asChild, 'button'), { type: asChild ? undefined : 'button', 'aria-expanded': c.o, onClick: (e) => { onClick?.(e); if (!hover) c.set(!c.o); }, ...p }); };
  const Content = ({ className, align = 'center', side = 'bottom', sideOffset, children, ...p }) => {
    const c = useContext(Ctx);
    if (!c.o) return null;
    const pos = cn(side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2', align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2');
    return h('div', { className: cn('absolute z-50', pos, className), ...p }, children);
  };
  return { Ctx, Root, Trigger, Content };
}
const popover = makePopup();
export const Popover = popover.Root;
export const PopoverTrigger = popover.Trigger;
export const PopoverContent = ({ className, ...p }) => h(popover.Content, { className: cn('w-72 rounded-md border border-slate-200 bg-white p-4 text-slate-950 shadow-md outline-none', className), ...p });
export const PopoverAnchor = ({ children }) => children;

const hoverCard = makePopup(true);
export const HoverCard = hoverCard.Root;
export const HoverCardTrigger = hoverCard.Trigger;
export const HoverCardContent = ({ className, ...p }) => h(hoverCard.Content, { className: cn('w-64 rounded-md border border-slate-200 bg-white p-4 shadow-md', className), ...p });

const tooltip = makePopup(true);
export const TooltipProvider = ({ children }) => children;
export const Tooltip = tooltip.Root;
export const TooltipTrigger = tooltip.Trigger;
export const TooltipContent = ({ className, side = 'top', ...p }) => h(tooltip.Content, { side, className: cn('whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs text-white', className), ...p });

const menu = makePopup();
export const DropdownMenu = menu.Root;
export const DropdownMenuTrigger = menu.Trigger;
export const DropdownMenuContent = ({ className, align = 'start', ...p }) => h(menu.Content, { align, role: 'menu', className: cn('min-w-[8rem] overflow-hidden rounded-md border border-slate-200 bg-white p-1 text-slate-950 shadow-md', className), ...p });
export const DropdownMenuItem = ({ className, onSelect, onClick, disabled, inset, ...p }) => {
  const c = useContext(menu.Ctx);
  return h('div', { role: 'menuitem', 'data-disabled': disabled ? '' : undefined, onClick: (e) => { if (disabled) return; onClick?.(e); onSelect?.(e); c.set(false); },
    className: cn('relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-slate-100', inset && 'pl-8', disabled && 'pointer-events-none opacity-50', className), ...p });
};
export const DropdownMenuCheckboxItem = ({ checked, onCheckedChange, children, className, ...p }) =>
  h(DropdownMenuItem, { onSelect: () => onCheckedChange?.(!checked), className: cn('pl-8', className), ...p }, h('span', { className: 'absolute left-2' }, checked ? '✓' : ''), children);
export const DropdownMenuLabel = simple('div', 'px-2 py-1.5 text-sm font-semibold', 'DropdownMenuLabel');
export const DropdownMenuSeparator = simple('div', '-mx-1 my-1 h-px bg-slate-100', 'DropdownMenuSeparator');
export const DropdownMenuGroup = (p) => h('div', p);
export const DropdownMenuShortcut = simple('span', 'ml-auto text-xs tracking-widest opacity-60', 'DropdownMenuShortcut');

// ---- accordion, collapsible
const AccCtx = createContext(null);
const AccItemCtx = createContext(null);
export const Accordion = ({ type = 'single', collapsible, value, defaultValue, onValueChange, className, children, ...p }) => {
  const [v, set] = useControllable(value, defaultValue ?? (type === 'multiple' ? [] : ''), onValueChange);
  const isOpen = (x) => (type === 'multiple' ? (v || []).includes(x) : v === x);
  const toggle = (x) => set(type === 'multiple' ? (isOpen(x) ? v.filter((y) => y !== x) : [...(v || []), x]) : isOpen(x) ? (collapsible === false ? x : '') : x);
  return h(AccCtx.Provider, { value: { isOpen, toggle } }, h('div', { className, ...p }, children));
};
export const AccordionItem = ({ value, className, children, ...p }) => h(AccItemCtx.Provider, { value }, h('div', { className: cn('border-b border-slate-200', className), ...p }, children));
export const AccordionTrigger = ({ className, children, ...p }) => {
  const a = useContext(AccCtx), v = useContext(AccItemCtx);
  const open = a.isOpen(v);
  return h('h3', { className: 'flex' }, h('button', { type: 'button', 'aria-expanded': open, 'data-state': open ? 'open' : 'closed', onClick: () => a.toggle(v),
    className: cn('flex flex-1 items-center justify-between py-4 text-sm font-medium transition-all hover:underline text-left', className), ...p },
  children, h('span', { className: cn('transition-transform', open && 'rotate-180') }, '▾')));
};
export const AccordionContent = ({ className, children, ...p }) => {
  const a = useContext(AccCtx), v = useContext(AccItemCtx);
  return a.isOpen(v) ? h('div', { className: 'overflow-hidden text-sm', ...p }, h('div', { className: cn('pb-4 pt-0', className) }, children)) : null;
};
const CollCtx = createContext(null);
export const Collapsible = ({ open, defaultOpen, onOpenChange, children, className, ...p }) => {
  const [o, set] = useControllable(open, !!defaultOpen, onOpenChange);
  return h(CollCtx.Provider, { value: { o, set } }, h('div', { className, 'data-state': o ? 'open' : 'closed', ...p }, children));
};
export const CollapsibleTrigger = ({ asChild, onClick, ...p }) => { const c = useContext(CollCtx); return h(pick(asChild, 'button'), { type: asChild ? undefined : 'button', onClick: (e) => { onClick?.(e); c.set(!c.o); }, ...p }); };
export const CollapsibleContent = ({ children, ...p }) => { const c = useContext(CollCtx); return c.o ? h('div', p, children) : null; };

// ---- table, avatar, scroll area
export const Table = forwardRef(({ className, ...p }, ref) => h('div', { className: 'relative w-full overflow-auto' }, h('table', { ref, className: cn('w-full caption-bottom text-sm', className), ...p })));
export const TableHeader = simple('thead', '[&_tr]:border-b', 'TableHeader');
export const TableBody = simple('tbody', '[&_tr:last-child]:border-0', 'TableBody');
export const TableFooter = simple('tfoot', 'border-t bg-slate-100/50 font-medium', 'TableFooter');
export const TableRow = simple('tr', 'border-b border-slate-200 transition-colors hover:bg-slate-100/50', 'TableRow');
export const TableHead = simple('th', 'h-10 px-2 text-left align-middle font-medium text-slate-500', 'TableHead');
export const TableCell = simple('td', 'p-2 align-middle', 'TableCell');
export const TableCaption = simple('caption', 'mt-4 text-sm text-slate-500', 'TableCaption');

const AvatarCtx = createContext(null);
export const Avatar = ({ className, children, ...p }) => {
  const [loaded, setLoaded] = useState(false);
  return h(AvatarCtx.Provider, { value: { loaded, setLoaded } }, h('span', { className: cn('relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full', className), ...p }, children));
};
export const AvatarImage = ({ className, src, alt = '', ...p }) => {
  const a = useContext(AvatarCtx);
  return src ? h('img', { src, alt, onLoad: () => a.setLoaded(true), onError: () => a.setLoaded(false), className: cn('aspect-square h-full w-full', !a.loaded && 'hidden', className), ...p }) : null;
};
export const AvatarFallback = ({ className, ...p }) => { const a = useContext(AvatarCtx); return a.loaded ? null : h('span', { className: cn('flex h-full w-full items-center justify-center rounded-full bg-slate-100', className), ...p }); };
export const ScrollArea = ({ className, children, ...p }) => h('div', { className: cn('relative overflow-auto', className), ...p }, children);
export const ScrollBar = () => null;
export const AspectRatio = ({ ratio = 1, style, ...p }) => h('div', { style: { aspectRatio: String(ratio), ...style }, ...p });

// ---- toasts: useToast / toast (shadcn) and Toaster
const toastSubs = new Set();
let toasts = [];
export function toast({ title, description, variant, duration = 4000 } = {}) {
  const id = Math.random().toString(36).slice(2);
  toasts = [...toasts, { id, title, description, variant }];
  toastSubs.forEach((fn) => fn(toasts));
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); toastSubs.forEach((fn) => fn(toasts)); }, duration);
  return { id, dismiss: () => { toasts = toasts.filter((t) => t.id !== id); toastSubs.forEach((fn) => fn(toasts)); } };
}
export function useToast() {
  const [list, set] = useState(toasts);
  useEffect(() => { toastSubs.add(set); return () => toastSubs.delete(set); }, []);
  return { toast, toasts: list, dismiss: () => { toasts = []; toastSubs.forEach((fn) => fn(toasts)); } };
}
export function Toaster() {
  const { toasts: list } = useToast();
  return h('div', { className: 'fixed bottom-4 right-4 z-[100] flex flex-col gap-2' }, list.map((t) =>
    h('div', { key: t.id, className: cn('w-80 rounded-md border p-4 shadow-lg', t.variant === 'destructive' ? 'border-red-600 bg-red-600 text-white' : 'border-slate-200 bg-white') },
      t.title ? h('div', { className: 'text-sm font-semibold' }, t.title) : null, t.description ? h('div', { className: 'text-sm opacity-90' }, t.description) : null)));
}

// Hooks some artifacts import from "@/hooks/...".
export function useIsMobile() {
  const [m, set] = useState(typeof window !== 'undefined' && window.innerWidth < 768);
  useEffect(() => { const f = () => set(window.innerWidth < 768); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return m;
}
export const useMobile = useIsMobile;
export { useId };
