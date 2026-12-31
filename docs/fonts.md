# fonts

Archivo, served from this origin — `public/fonts`, declared in
`src/styles/fonts.css`. No connection to fonts.googleapis.com, no DNS and no
round trip before the first paint. Four files cover the eight faces the site
sets, because they are Google's subsets of the variable face and each carries
the whole 200–800 axis.

`src/assets/fonts/*.ttf` is a second copy, and not a mistake: Satori draws the
social cards and wants a file per weight and does not decompress woff2. Those
are never served.

Refreshing either: fetch the stylesheet with a browser User-Agent (which is
what makes Google answer in woff2) and take the URLs out of it. OFL 1.1, text
in `public/fonts/OFL.txt`.
