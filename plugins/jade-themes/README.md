# Jade themes

The default theme plugin: Jade Dark, Jade Light and the themes that many editors have. It has no code. `plugin.toml` lists each file of `themes/`, and `schemas/theme.schema.json` at the root of the repository says what each color is for.

## Where the colors come from

| Themes      | Palette                                                                             |
| ----------- | ----------------------------------------------------------------------------------- |
| Ayu         | https://github.com/ayu-theme/ayu-colors                                             |
| Catppuccin  | https://github.com/catppuccin/palette                                               |
| Dracula     | https://github.com/dracula/visual-studio-code                                       |
| Everforest  | https://github.com/sainnhe/everforest, with the medium contrast                     |
| GitHub      | https://github.com/primer/primitives                                                |
| Gruvbox     | https://github.com/morhetz/gruvbox, with the medium contrast                        |
| Kanagawa    | https://github.com/rebelot/kanagawa.nvim                                            |
| Monokai     | https://github.com/microsoft/vscode, in `extensions/theme-monokai`                  |
| Nord        | https://github.com/nordtheme/nord                                                   |
| One         | https://github.com/atom/atom, in `packages/one-dark-ui` and `packages/one-light-ui` |
| Rosé Pine   | https://github.com/rose-pine/palette                                                |
| Solarized   | https://github.com/altercation/solarized                                            |
| Tokyo Night | https://github.com/folke/tokyonight.nvim                                            |

## Where they differ from the palette

- A text or a mark that has too little contrast on one of the four surfaces keeps its hue and gets lighter, or darker in a light theme, only as far as the tests ask. The light themes change the most.
- The second text of a row that a list marks is `muted-foreground`, on `card` under 14% of `foreground`. It has 4.5 to 1 there too, which moved it a little in Ayu Dark, Ayu Mirage, GitHub, Rosé Pine and Rosé Pine Moon.
- The three levels of text stay apart: `muted-foreground` has at least 1.15 times the contrast of `tertiary`, and `foreground` 1.1 times that of `muted-foreground`.
- Where a palette has fewer surfaces or lines than Jade draws, the missing one is a shade between two of its colors or beside one of them.
