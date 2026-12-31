import React, { useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Contrast,
  GraduationCap,
  Home,
  Menu,
  Moon,
  Palette,
  Radio,
  Send,
  Shield,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useI18n, type Language } from '@/lib/i18n';
import { STYLE_CATALOG, useTheme, type SiteStyle } from '@/lib/theme';

export type ActiveRoute = 'home' | 'morse' | 'keyer' | 'signal' | 'cw-defense' | 'ham-guide' | '404';

interface NavLinkItem {
  id: ActiveRoute;
  href: string;
  labelKey: string;
  fallback: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavLinkItem[] = [
  { id: 'home', href: '/', labelKey: 'nav_home', fallback: 'Home', icon: Home },
  { id: 'morse', href: '/morse/', labelKey: 'home_morse_title', fallback: 'Morse', icon: GraduationCap },
  { id: 'keyer', href: '/keyer/', labelKey: 'nav_keyer', fallback: 'Free Keyer', icon: Activity },
  { id: 'signal', href: '/signal/', labelKey: 'nav_signal', fallback: 'Signal Lab', icon: Send },
  { id: 'cw-defense', href: '/cw-defense/', labelKey: 'nav_defense', fallback: 'CW Defense', icon: Shield },
  { id: 'ham-guide', href: '/ham-guide/', labelKey: 'nav_guide', fallback: 'HAM Guide', icon: BookOpen },
];

export interface SiteShellProps {
  activeRoute: ActiveRoute;
  children: React.ReactNode;
  pageSubNav?: React.ReactNode;
  hideFooter?: boolean;
  fullHeight?: boolean;
}

export function SiteShell({
  activeRoute,
  children,
  pageSubNav,
  hideFooter = false,
  fullHeight = false,
}: SiteShellProps) {
  const { lang, setLang, t } = useI18n();
  const { style, themeMode, resolvedTheme, setStyle, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const themeLabel =
    themeMode === 'light'
      ? t('theme_mode_light', 'Theme: Light')
      : themeMode === 'dark'
        ? t('theme_mode_dark', 'Theme: Dark')
        : t('theme_mode_system', 'Theme: Auto (System)');

  const activeEntry = STYLE_CATALOG.find((s) => s.id === style) || STYLE_CATALOG[0];
  const activeSwatchColor = activeEntry.swatches[resolvedTheme][2];

  return (
    <TooltipProvider delayDuration={250}>
      <div className={cn('min-h-dvh flex flex-col bg-background text-foreground', fullHeight && 'h-dvh')}>
        {/* Unified Sticky shadcn/ui Header */}
        <header className="site-header glass-header sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur-md supports-[backdrop-filter]:bg-background/80 safe-pt">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
            {/* Left: Mobile Drawer Trigger + Brand + Desktop Nav */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="lg:hidden h-11 w-11 shrink-0"
                    aria-label={t('nav_menu_open', 'Open navigation menu')}
                  >
                    <Menu className="h-5 w-5" aria-hidden="true" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[290px] sm:w-[320px]">
                  <SheetHeader className="text-left">
                    <SheetTitle className="flex items-center gap-2.5">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-primary text-primary-foreground">
                        <Radio className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>{t('home_title', 'Learn Hub')}</span>
                    </SheetTitle>
                    <SheetDescription>
                      {t('hub_badge', 'CW · Telegraphy · Amateur Radio')}
                    </SheetDescription>
                  </SheetHeader>
                  <nav className="mt-6 flex flex-col gap-1" aria-label="Main navigation">
                    {NAV_ITEMS.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeRoute === item.id;
                      return (
                        <a
                          key={item.id}
                          href={item.href}
                          onClick={() => setMobileMenuOpen(false)}
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'flex min-h-[44px] items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                            isActive
                              ? 'bg-secondary text-foreground font-semibold'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          )}
                        >
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{t(item.labelKey, item.fallback)}</span>
                        </a>
                      );
                    })}
                  </nav>
                </SheetContent>
              </Sheet>

              <a
                href="/"
                className="logo flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
              >
                <span
                  className="logo-icon inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-primary text-primary-foreground shadow-xs"
                  aria-hidden="true"
                >
                  <Radio className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="logo-title truncate text-base font-semibold tracking-tight text-foreground">
                  {t('home_title', 'Learn Hub')}
                </span>
              </a>

              <nav className="hidden lg:flex items-center gap-1 ml-3" aria-label="Primary">
                {NAV_ITEMS.filter((item) => item.id !== 'home').map((item) => {
                  const isActive = activeRoute === item.id;
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'inline-flex h-9 items-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? 'bg-secondary text-foreground font-semibold'
                          : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                      )}
                    >
                      {t(item.labelKey, item.fallback)}
                    </a>
                  );
                })}
              </nav>
            </div>

            {/* Right: Language Select, Style Switcher DropdownMenu, 3-State Theme Toggle */}
            <div className="header-actions flex items-center gap-1.5 sm:gap-2 shrink-0">
              {activeRoute !== 'home' && (
                <a
                  href="/"
                  className="home-btn hidden sm:inline-flex lg:hidden h-11 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={t('nav_home', 'Home')}
                >
                  <Home className="h-4 w-4" aria-hidden="true" />
                  <span>{t('nav_home', 'Home')}</span>
                </a>
              )}

              <select
                id="lang-select"
                className="lang-select h-11 min-w-[54px] rounded-md border border-input bg-background px-2 text-xs font-mono font-medium text-foreground shadow-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                aria-label="Select language"
                value={lang}
                onChange={(e) => setLang(e.target.value as Language)}
              >
                <option value="en">EN</option>
                <option value="zh">中文</option>
              </select>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    id="style-toggle"
                    variant="outline"
                    size="icon"
                    className="style-toggle relative h-11 w-11 shrink-0"
                    aria-label={t('style_menu_title', 'Theme Preset')}
                  >
                    <Palette className="h-[18px] w-[18px]" aria-hidden="true" />
                    <span
                      className="pointer-events-none absolute right-1.5 bottom-1.5 h-2 w-2 rounded-full border border-background"
                      style={{ backgroundColor: activeSwatchColor }}
                      aria-hidden="true"
                    />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent id="style-menu" align="end" className="w-60">
                  <DropdownMenuLabel className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                    {t('style_menu_title', 'Theme Preset')}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup
                    value={style}
                    onValueChange={(val) => setStyle(val as SiteStyle)}
                  >
                    {STYLE_CATALOG.map((item) => {
                      const swatches = item.swatches[resolvedTheme];
                      return (
                        <DropdownMenuRadioItem
                          key={item.id}
                          value={item.id}
                          data-style-option={item.id}
                          className="flex min-h-[44px] items-center justify-between gap-2 pr-2.5 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium leading-tight truncate">
                              {t(item.nameKey, item.nameFallback)}
                            </div>
                            <div className="text-[11px] text-muted-foreground leading-tight mt-0.5 truncate">
                              {t(item.descKey, item.descFallback)}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
                            {swatches.map((color, idx) => (
                              <span
                                key={idx}
                                className="h-3 w-3 rounded-[3px] border border-border/80"
                                style={{ backgroundColor: color }}
                              />
                            ))}
                          </span>
                        </DropdownMenuRadioItem>
                      );
                    })}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                id="theme-toggle"
                variant="outline"
                size="icon"
                className="theme-toggle h-11 w-11 shrink-0"
                onClick={() => toggleTheme()}
                data-theme-mode={themeMode}
                aria-label={themeLabel}
                title={themeLabel}
              >
                <Contrast
                  className={cn('system-icon h-[18px] w-[18px]', themeMode !== 'system' && 'hidden')}
                  aria-hidden="true"
                />
                <Sun
                  className={cn('sun-icon h-[18px] w-[18px]', themeMode !== 'light' && 'hidden')}
                  aria-hidden="true"
                />
                <Moon
                  className={cn('moon-icon h-[18px] w-[18px]', themeMode !== 'dark' && 'hidden')}
                  aria-hidden="true"
                />
              </Button>
            </div>
          </div>

          {pageSubNav}
        </header>

        {/* Main Content */}
        <main className={cn('flex-1 w-full', fullHeight && 'min-h-0 flex flex-col')}>
          {children}
        </main>

        {!hideFooter && (
          <footer className="border-t border-border bg-muted/30 safe-pb mt-12">
            <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-3 px-4 sm:px-6 py-6 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('home_title', 'Learn Hub')}</span>
                <span className="text-muted-foreground font-normal">· {new Date().getFullYear()}</span>
              </div>
              <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5" aria-label="Footer">
                {NAV_ITEMS.map((item) => (
                  <a
                    key={item.id}
                    href={item.href}
                    className="hover:text-foreground transition-colors"
                  >
                    {t(item.labelKey, item.fallback)}
                  </a>
                ))}
              </nav>
            </div>
          </footer>
        )}
      </div>
    </TooltipProvider>
  );
}
