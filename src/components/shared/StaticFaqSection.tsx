import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export interface FaqEntry {
  question: string;
  answer: string;
}

export function StaticFaqSection({
  id = 'faq',
  title = 'Frequently Asked Questions',
  items,
}: {
  id?: string;
  title?: string;
  items: FaqEntry[];
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="seo-faq-section mt-10">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle id={`${id}-heading`} className="text-lg font-semibold tracking-tight">
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="seo-faq-list">
            {items.map((item) => (
              <details key={item.question} className="seo-faq-item">
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
