import React from 'react';
import { ArrowRight, BookOpen, GraduationCap, Home } from 'lucide-react';
import { SiteShell } from '@/components/layout/SiteShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { useI18n } from '@/lib/i18n';

export function NotFoundPage() {
  const { t } = useI18n();

  const links = [
    {
      href: '/',
      title: 'Learn Hub Home',
      desc: 'Return to the homepage to browse all interactive learning tools.',
      icon: Home,
    },
    {
      href: '/morse/',
      title: 'Morse Code Trainer',
      desc: 'Interactive reference chart, guided 12-lesson course, practice studio, and HAM CW drills.',
      icon: GraduationCap,
    },
    {
      href: '/ham-guide/',
      title: 'HAM Radio Guide',
      desc: "Beginner's guide to amateur radio: phonetic alphabet, RST signal reports, and first QSO procedures.",
      icon: BookOpen,
    },
  ];

  return (
    <SiteShell activeRoute="404">
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-12 sm:py-16">
        <div className="text-center max-w-xl mx-auto">
          <Badge variant="outline" className="font-mono text-xs mb-4">
            SIGNAL LOST · 404
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-foreground">
            {t('not_found_title', 'Page Not Found')}
          </h1>
          <p className="mt-3 text-base text-muted-foreground">
            {t(
              'not_found_desc',
              'The signal you are looking for does not exist or has moved to a different frequency.'
            )}
          </p>
          <div className="mt-6">
            <Button asChild size="lg" className="min-h-[44px]">
              <a href="/">
                <Home className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('not_found_home', 'Back to Learn Hub')}
              </a>
            </Button>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-4">
          {links.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.href}
                href={item.href}
                className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full flex flex-col justify-between hover:border-foreground/30 transition-colors">
                  <CardHeader>
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-secondary text-secondary-foreground mb-2">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <CardTitle className="text-base">{item.title}</CardTitle>
                    <CardDescription className="text-sm">{item.desc}</CardDescription>
                  </CardHeader>
                  <CardFooter className="text-xs font-medium text-muted-foreground group-hover:text-foreground">
                    <span className="inline-flex items-center gap-1">
                      Open <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </CardFooter>
                </Card>
              </a>
            );
          })}
        </div>
      </div>
    </SiteShell>
  );
}
