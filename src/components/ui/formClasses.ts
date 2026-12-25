/**
 * Compact form styling shared by the app's forms. Tailwind's reset strips the
 * border and padding of inputs; App.css sets their height, radius and colour.
 */
/** An input or select without a width, for fields that size themselves. */
export const controlCls = 'border px-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:text-gray-400 disabled:cursor-not-allowed';
export const fieldCls = `w-full ${controlCls}`;
export const textareaCls = `${fieldCls} py-1.5 resize-none`;
export const labelCls = 'block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1';
export const hintCls = 'text-[11px] text-gray-400 dark:text-gray-500';
export const errorCls = 'mt-1 text-[11px] text-red-600 dark:text-red-400';

/**
 * A titled block of a form: put sectionCls on a <fieldset> and legendCls on its
 * <legend>. The legend sits above the grid, not in it, because a rendered
 * <legend> is never a grid item.
 */
export const sectionCls = 'grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2.5';
export const legendCls = 'pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500';

/** Cancel / Save row at the foot of a popup form. */
export const footerCls = 'flex justify-end gap-2 mt-4 pt-3 border-t border-gray-200 dark:border-gray-700';
export const btnSecondaryCls = 'h-8 px-3 text-[13px] border border-gray-300 dark:border-gray-600 rounded-md text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700';
export const btnPrimaryCls = 'h-8 px-3 text-[13px] font-medium bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-md inline-flex items-center gap-1.5';
