import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Joins class names. When two clash, such as px-2 and px-4, the last one wins. */
export function cn(...classes: ClassValue[]) {
  return twMerge(clsx(classes));
}
