/**
 * The web page around the app (docs/DESIGN.md 11.14): Expo Router's default root HTML for static and server
 * rendering, with `viewport-fit=cover`, so the page reaches under the notch and the home indicator and
 * `env(safe-area-inset-*)` reports them to the safe-area views. It only runs in Node at export time, and is not used
 * by `web.output: 'single'` (see 11.14).
 */
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />
        {/* The page doesn't scroll: the app's ScrollViews do, as on iOS and Android. */}
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
