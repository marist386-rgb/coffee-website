import react from '@vitejs/plugin-react';
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';
import { config } from './src/config.ts';
import { configMistakes } from './src/lib/check-config.ts';
import type { WeekDay } from './src/lib/types.ts';

const mistakes = configMistakes(config);
if (mistakes.length > 0) throw new Error(`в src/config.ts нужно исправить:\n- ${mistakes.join('\n- ')}\n`);

export default defineConfig({
  // Относительные пути: готовая папка dist работает на любом хостинге и в любой подпапке.
  base: './',
  plugins: [react(), shopHead()],
  css: {
    // Ради @custom-media: граница между телефоном и компьютером записана в стилях один раз.
    transformer: 'lightningcss',
    lightningcss: { drafts: { customMedia: true } },
  },
  build: {
    target: 'es2022',
    // three.js большой сам по себе. Он загружается отдельно и не задерживает меню.
    chunkSizeWarningLimit: 1300,
  },
});

/** Заголовок, описание, соцсети и разметка CafeOrCoffeeShop берутся из src/config.ts. */
function shopHead(): Plugin {
  return {
    name: 'shop-head',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const place = config.city ? `, ${config.city}` : '';
        const title = `${config.name}${place}: кофе с собой и десерты`;
        const site = config.siteUrl?.replace(/\/+$/, '');
        const image = site ? `${site}/og.jpg` : './og.jpg';

        const og: Record<string, string> = {
          'og:type': 'website',
          'og:locale': 'ru_RU',
          'og:site_name': config.name,
          'og:title': title,
          'og:description': config.description,
          'og:image': image,
          'og:image:width': '1200',
          'og:image:height': '630',
          'og:image:alt': `${config.name}: стакан кофе с собой`,
          ...(site ? { 'og:url': `${site}/` } : {}),
        };

        const files = Object.keys(bundle ?? {});
        const fonts = files.filter((file) => /manrope-(latin|cyrillic)-wght.*\.woff2$/.test(file));
        // 3D качается сразу, но уступает дорогу меню и шрифтам.
        const scene = files.filter((file) => /Scene-.*\.js$/.test(file));

        const tags: HtmlTagDescriptor[] = [
          { tag: 'title', children: title },
          { tag: 'meta', attrs: { name: 'description', content: config.description } },
          ...Object.entries(og).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
          { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
          ...(site ? [{ tag: 'link', attrs: { rel: 'canonical', href: `${site}/` } }] : []),
          { tag: 'link', attrs: { rel: 'icon', href: './favicon.png', type: 'image/png' } },
          { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './apple-touch-icon.png' } },
          ...fonts.map((file) => ({
            tag: 'link',
            attrs: { rel: 'preload', href: `./${file}`, as: 'font', type: 'font/woff2', crossorigin: '' },
          })),
          ...scene.map((file) => ({
            tag: 'link',
            attrs: { rel: 'modulepreload', href: `./${file}`, crossorigin: '', fetchpriority: 'low' },
          })),
          {
            tag: 'script',
            attrs: { type: 'application/ld+json' },
            children: JSON.stringify(shopData(site, image)).replaceAll('<', '\\u003c'),
          },
        ];
        return tags.map((tag) => ({ ...tag, injectTo: 'head' }));
      },
    },
  };
}

/** Поисковикам сообщаем только то, что владелец указал сам. Примерные цены и часы сюда не попадают. */
function shopData(site: string | undefined, image: string) {
  const days: Record<WeekDay, string> = {
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
    sat: 'Saturday',
    sun: 'Sunday',
  };
  const real = !config.demo;
  return {
    '@context': 'https://schema.org',
    '@type': 'CafeOrCoffeeShop',
    name: config.name,
    slogan: config.slogan,
    description: config.description,
    ...(site ? { url: `${site}/`, image } : {}),
    ...(config.phone ? { telephone: config.phone } : {}),
    ...(config.address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: config.address,
            ...(config.city ? { addressLocality: config.city } : {}),
          },
        }
      : {}),
    ...(config.instagram ? { sameAs: [`https://www.instagram.com/${config.instagram}/`] } : {}),
    currenciesAccepted: config.currency.code,
    ...(real
      ? {
          openingHoursSpecification: (Object.keys(days) as WeekDay[]).flatMap((day) => {
            const hours = config.hours.week[day];
            return hours
              ? [{ '@type': 'OpeningHoursSpecification', dayOfWeek: days[day], opens: hours[0], closes: hours[1] }]
              : [];
          }),
          hasMenu: {
            '@type': 'Menu',
            hasMenuSection: config.menu.map((group) => ({
              '@type': 'MenuSection',
              name: group.title,
              hasMenuItem: group.items.map((item) => ({
                '@type': 'MenuItem',
                name: item.name,
                ...(item.note ? { description: item.note } : {}),
                offers: (typeof item.price === 'number' ? [['', item.price] as const] : Object.entries(item.price)).map(
                  ([size, price]) => ({
                    '@type': 'Offer',
                    ...(size ? { name: size } : {}),
                    price,
                    priceCurrency: config.currency.code,
                    availability: `https://schema.org/${item.inStock === false ? 'OutOfStock' : 'InStock'}`,
                  }),
                ),
              })),
            })),
          },
        }
      : {}),
  };
}
