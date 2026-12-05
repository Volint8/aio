// Icons drawn exactly as in the Apraizal design. All are decorative: the text next to them carries the meaning.

type Props = { size?: number };
const base = (size: number) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
});

export const HomeIcon = ({ size = 22 }: Props) => (
  <svg {...base(size)}><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" /></svg>
);
export const TasksIcon = ({ size = 22 }: Props) => (
  <svg {...base(size)}><path d="M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17" /></svg>
);
export const GoalsIcon = ({ size = 22 }: Props) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></svg>
);
export const ReviewIcon = ({ size = 22 }: Props) => (
  <svg {...base(size)}><path d="M6 3h9l4 4v14H6z" /><path d="M9 13l2 2 4-4" /></svg>
);
export const BellIcon = ({ size = 22 }: Props) => (
  <svg {...base(size)}><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
);
export const PlusIcon = ({ size = 24 }: Props) => (
  <svg {...base(size)} strokeWidth={2.2}><path d="M12 5v14M5 12h14" /></svg>
);
export const SearchIcon = ({ size = 18 }: Props) => (
  <svg {...base(size)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const BackIcon = ({ size = 20 }: Props) => (
  <svg {...base(size)} strokeWidth={2}><path d="m15 18-6-6 6-6" /></svg>
);
export const ChevronIcon = ({ size = 16 }: Props) => (
  <svg {...base(size)} strokeWidth={2}><path d="m9 6 6 6-6 6" /></svg>
);
export const CloseIcon = ({ size = 20 }: Props) => (
  <svg {...base(size)} strokeWidth={2}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const CheckIcon = ({ size = 16 }: Props) => (
  <svg {...base(size)} strokeWidth={2.4}><path d="m5 12 5 5 9-10" /></svg>
);
export const FileIcon = ({ size = 18 }: Props) => (
  <svg {...base(size)}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></svg>
);
export const MoreIcon = ({ size = 20 }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
);
