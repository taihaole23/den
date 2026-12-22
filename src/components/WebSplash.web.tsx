// Website only: takes away the "den." splash that public/index.html shows while the app loads.
//
// It goes once the first screen has really been drawn. "We know where you belong"
// (useStartRoute) isn't enough by itself: each screen's code is a separate download, so there can
// still be a blank moment after that. While we're checking or downloading, the page has no words on
// it, so the first words you could read inside #root mean a screen is up. Three things don't count:
// the island's labels and the iPhone tip card (both drawn before Home is), and tabs built out of sight.

import { useEffect } from 'react';

const FADE_MS = 220; // same as the transition on #splash in public/index.html

function screenIsUp(root: HTMLElement) {
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const el = texts.currentNode.parentElement;
    if (!el || !texts.currentNode.nodeValue?.trim() || el.closest('[role="tab"], #iphone-tip')) continue;
    // No boxes = display: none, which hides a whole tab.
    if (el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible') return true;
  }
  return false;
}

export function WebSplash() {
  useEffect(() => {
    const splash = document.getElementById('splash');
    const root = document.getElementById('root');
    if (!splash || !root) return;

    const fadeIfDrawn = () => {
      if (!screenIsUp(root)) return;
      watcher.disconnect();
      splash.classList.add('gone');
      setTimeout(() => splash.remove(), FADE_MS);
    };
    const watcher = new MutationObserver(fadeIfDrawn);
    watcher.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
    fadeIfDrawn(); // already drawn
    return () => watcher.disconnect();
  }, []);

  return null;
}
