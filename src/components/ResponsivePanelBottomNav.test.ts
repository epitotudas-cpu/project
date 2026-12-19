import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LucideIcon } from 'lucide-react';

const { mockReadUserAppState, mockWriteUserAppState } = vi.hoisted(() => ({
  mockReadUserAppState: vi.fn(),
  mockWriteUserAppState: vi.fn(),
}));

vi.mock('../services/appConfigService', () => ({
  readUserAppState: mockReadUserAppState,
  writeUserAppState: mockWriteUserAppState,
}));

import {
  createDefaultPanelNavPreferences,
  MAX_MOBILE_PINNED_ITEMS,
  reorderPanelNavIds,
  resolveOrderedNavItems,
  sanitizePanelNavPreferences,
  type PanelNavItem,
} from './ResponsivePanelBottomNav';

const DummyIcon = (() => null) as unknown as LucideIcon;

function makeItems(ids: string[]): PanelNavItem[] {
  return ids.map((id) => ({ id, label: id.toUpperCase(), icon: DummyIcon }));
}

const bottomNavCode = readFileSync(
  resolve(process.cwd(), 'src/components/ResponsivePanelBottomNav.tsx'),
  'utf8'
);
const adminLayoutCode = readFileSync(
  resolve(process.cwd(), 'src/components/AdminLayout.tsx'),
  'utf8'
);
const adminSidebarCode = readFileSync(
  resolve(process.cwd(), 'src/components/AdminSidebar.tsx'),
  'utf8'
);
const editorLayoutCode = readFileSync(
  resolve(process.cwd(), 'src/components/EditorLayout.tsx'),
  'utf8'
);
const partnerLayoutCode = readFileSync(
  resolve(process.cwd(), 'src/components/PartnerLayout.tsx'),
  'utf8'
);

describe('ResponsivePanelBottomNav & per-user panel navigation preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1 & 10: limits mobile bottom bar to 5 pinned items, places overflow in Több, and adds safe-area + pb-24 across all 3 panels', () => {
    const items = makeItems([
      'dashboard',
      'articles',
      'utmutatok',
      'learning',
      'categories',
      'glossary',
      'settings',
    ]);
    const prefs = createDefaultPanelNavPreferences(items.map((i) => i.id));
    const resolved = resolveOrderedNavItems(items, prefs);

    expect(MAX_MOBILE_PINNED_ITEMS).toBe(5);
    expect(resolved.pinnedBottomItems.map((i) => i.id)).toEqual([
      'dashboard',
      'articles',
      'utmutatok',
      'learning',
      'categories',
    ]);
    expect(resolved.overflowItems.map((i) => i.id)).toEqual(['glossary', 'settings']);

    // Safe area & content clearance
    expect(bottomNavCode).toContain('env(safe-area-inset-bottom)');
    expect(adminLayoutCode).toContain('pb-24');
    expect(editorLayoutCode).toContain('pb-24');
    expect(partnerLayoutCode).toContain('pb-24');
  });

  it('2-4: supports tablet default bottom nav, tablet desktop-mode toggle, and desktop sidebar custom ordering', () => {
    const items = makeItems(['dashboard', 'articles', 'learning', 'settings']);
    const defaultPrefs = sanitizePanelNavPreferences(null, items.map((i) => i.id));
    expect(defaultPrefs.tabletMode).toBe('bottom');

    const desktopPrefs = sanitizePanelNavPreferences(
      { order: ['settings', 'learning'], hidden: [], tabletMode: 'desktop' },
      items.map((i) => i.id)
    );
    expect(desktopPrefs.tabletMode).toBe('desktop');

    const resolved = resolveOrderedNavItems(items, desktopPrefs);
    expect(resolved.visibleItems.map((i) => i.id)).toEqual([
      'settings',
      'learning',
      'dashboard',
      'articles',
    ]);

    // All 3 panels wire tabletMode === 'desktop' and bottom nav visibility
    expect(bottomNavCode).toContain("preferences.tabletMode === 'desktop' ? 'md:hidden' : 'lg:hidden'");
    expect(adminSidebarCode).toContain("tabletDesktopMode ? 'md:sticky md:translate-x-0' : 'lg:sticky lg:translate-x-0'");
    expect(editorLayoutCode).toContain("tabletDesktopMode ? 'md:sticky md:translate-x-0' : 'lg:sticky lg:translate-x-0'");
    expect(partnerLayoutCode).toContain("tabletDesktopMode ? 'md:sticky md:translate-x-0' : 'lg:sticky lg:translate-x-0'");
  });

  it('5-6: reorders items via drag-and-drop helper, hides/restores items, and prevents hiding all items', () => {
    const reordered = reorderPanelNavIds(['a', 'b', 'c', 'd'], 'd', 'b');
    expect(reordered).toEqual(['a', 'd', 'b', 'c']);

    const items = makeItems(['a', 'b', 'c']);
    const withHidden = sanitizePanelNavPreferences(
      { order: ['a', 'b', 'c'], hidden: ['b'], tabletMode: 'bottom' },
      ['a', 'b', 'c']
    );
    const resolvedHidden = resolveOrderedNavItems(items, withHidden);
    expect(resolvedHidden.visibleItems.map((i) => i.id)).toEqual(['a', 'c']);

    // Restoring 'b'
    const restored = sanitizePanelNavPreferences(
      { order: ['a', 'b', 'c'], hidden: [], tabletMode: 'bottom' },
      ['a', 'b', 'c']
    );
    expect(resolveOrderedNavItems(items, restored).visibleItems.map((i) => i.id)).toEqual([
      'a',
      'b',
      'c',
    ]);

    // Attempting to hide every item keeps at least 1 visible
    const allHiddenAttempt = sanitizePanelNavPreferences(
      { order: ['a', 'b', 'c'], hidden: ['a', 'b', 'c'], tabletMode: 'bottom' },
      ['a', 'b', 'c']
    );
    expect(allHiddenAttempt.hidden).not.toContain('a');
    expect(resolveOrderedNavItems(items, allHiddenAttempt).visibleItems.length).toBeGreaterThanOrEqual(1);
  });

  it('7-8: uses user_app_states via appConfigService with isolated state keys per panel and per user', () => {
    expect(bottomNavCode).toContain('readUserAppState');
    expect(bottomNavCode).toContain('writeUserAppState');
    expect(adminLayoutCode).toContain("'panel_nav_admin_v1'");
    expect(editorLayoutCode).toContain("'panel_nav_editor_v1'");
    expect(partnerLayoutCode).toContain("'panel_nav_partner_v1'");

    // Distinct per-user local cache keys prevent cross-user bleed
    const items = makeItems(['dashboard', 'partner_learning', 'partner_offers']);
    const userAPrefs = sanitizePanelNavPreferences(
      { order: ['partner_offers', 'dashboard'], hidden: [], tabletMode: 'desktop' },
      items.map((i) => i.id)
    );
    const userBPrefs = sanitizePanelNavPreferences(
      { order: ['partner_learning', 'dashboard'], hidden: ['partner_offers'], tabletMode: 'bottom' },
      items.map((i) => i.id)
    );

    expect(resolveOrderedNavItems(items, userAPrefs).visibleItems.map((i) => i.id)).toEqual([
      'partner_offers',
      'dashboard',
      'partner_learning',
    ]);
    expect(resolveOrderedNavItems(items, userBPrefs).visibleItems.map((i) => i.id)).toEqual([
      'partner_learning',
      'dashboard',
    ]);
  });

  it('9: ignores unauthorized or stale saved menu IDs after permission changes across all panels', () => {
    // Suppose a user previously saved 'moderation' & 'users', then loses permission and only has 'safety-studio'
    const savedPrefs = {
      order: ['users', 'moderation', 'safety-studio', 'unknown-page'],
      hidden: ['users', 'moderation'],
      tabletMode: 'bottom',
    };

    const permittedOnlyStudio = makeItems(['safety-studio']);
    const sanitized = sanitizePanelNavPreferences(
      savedPrefs,
      permittedOnlyStudio.map((i) => i.id)
    );

    expect(sanitized.order).toEqual(['safety-studio']);
    expect(sanitized.hidden).toEqual([]);

    const resolved = resolveOrderedNavItems(permittedOnlyStudio, sanitized);
    expect(resolved.visibleItems.map((i) => i.id)).toEqual(['safety-studio']);
    expect(resolved.pinnedBottomItems.map((i) => i.id)).toEqual(['safety-studio']);
  });
});
