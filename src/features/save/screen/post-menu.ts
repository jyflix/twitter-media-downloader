/**
 * The PostCard's `•••` menu on the Save screen (docs/DESIGN.md 6.7, 11.4): what each item does to the post, and
 * whether a copy shows the app's own toast.
 */
import type { PostMenuAction } from '@/features/post/components/post-menu';

/** What an item of the menu does, with what. */
export type MenuEffect =
  | { readonly kind: 'open'; readonly url: string }
  | { readonly kind: 'copy'; readonly text: string; readonly what: 'link' | 'text' }
  | { readonly kind: 'share'; readonly url: string }
  | { readonly kind: 'shareText'; readonly text: string };

/**
 * Open in X, Copy link, Copy text, Share link and Share text, for `post`. Copy text and Share text of a post without
 * text do nothing.
 */
export function menuEffect(action: PostMenuAction, post: { readonly url: string; readonly text: string }): MenuEffect | undefined {
  switch (action) {
    case 'openInX':
      return { kind: 'open', url: post.url };
    case 'copyLink':
      return { kind: 'copy', text: post.url, what: 'link' };
    case 'copyText':
      return post.text.trim() ? { kind: 'copy', text: post.text, what: 'text' } : undefined;
    case 'shareLink':
      return { kind: 'share', url: post.url };
    case 'shareText':
      return post.text.trim() ? { kind: 'shareText', text: post.text } : undefined;
  }
}

/** Android 13 (API 33) confirms every copy itself (11.4). */
const ANDROID_COPY_CONFIRMATION_API = 33;

/** Whether a copy shows `toast.linkCopied` or `toast.textCopied`: iOS, web and Android 7–12 do; Android 13+ shows its own. */
export function showsCopyToast(os: string, version: number | string): boolean {
  if (os !== 'android') return true;
  const api = typeof version === 'number' ? version : Number.parseInt(version, 10);
  return !(api >= ANDROID_COPY_CONFIRMATION_API);
}
