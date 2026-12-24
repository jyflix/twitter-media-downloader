/**
 * The web page around the app when `web.output` is `static` or `server`. The app is exported as `single`, which takes
 * public/index.html instead, so keep the two alike: `viewport-fit=cover` makes the page reach under the notch and the
 * home indicator, and reports their sizes to the safe-area views (docs/DESIGN.md 11.14).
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
