/** @type {import('tailwindcss').Config} */
const colors = require('tailwindcss/colors');

/* Healthrytix five-gem brand tokens.
 * Source of truth: src/styles/brand-tokens.css
 * The literals below mirror that file so Tailwind can generate opacity
 * modifiers (bg-neelam/20) and arbitrary-value maths, which var()
 * references cannot support in Tailwind 3. Keep the two in step. */
/* Reads a themed token as an RGB channel triplet, keeping Tailwind's
 * opacity modifiers (bg-surface-card/80, border-hairline/40) working. */
const v = (name) => `rgb(var(${name}) / <alpha-value>)`;

const gem = {
  neelamDeep: '#133863',
  neelamMid: '#1E5699',
  neelamTint: '#EBF2FA',
  jade: '#1F7A5C',
  jadeSoft: '#E6F4EF',
  amber: '#D97706',
  amberHover: '#B45309',
  amberSoft: '#FEF3C7',
  quartz: '#F7F9FB',
  quartzBorder: '#E2E8F0',
  mica: '#EFECE6',
  micaMuted: '#8A8175',
  earthDark: '#575047',
  borderStrong: '#C7D2DF',
  onAmber: '#1B1B1B',
};

module.exports = {
  /* Theme is driven by a `dark` class on <html>, set before paint by the
   * inline script in src/app/layout.tsx. Not 'media', because the user can
   * override the OS preference with the header toggle. */
  darkMode: 'class',
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        /* ---- The five gems, addressable by name ---- */
        /* Tonal ramps. Generated in OKLCH by interpolating between the
         * brand's OWN anchors, so each brand value lands exactly on a step:
         *   neelam-50 = tint, neelam-800 = mid, neelam-950 = deep
         *   jade-50   = soft, jade-700   = jade
         * Monotonic in lightness and in sRGB gamut. Contrast on white:
         *   neelam 600:4.3  700:5.6  800:7.4  900:9.4  950:11.8
         *   jade   600:4.1  700:5.3  800:7.1  900:9.5  950:12.6
         * Use 600 or darker for body text on a light surface. */
        neelam: {
          DEFAULT: gem.neelamDeep,
          deep: gem.neelamDeep,   // = neelam-950
          mid: gem.neelamMid,     // = neelam-800
          tint: gem.neelamTint,   // = neelam-50
          50: '#EBF2FA',
          100: '#D1DEEE',
          200: '#B6CAE3',
          300: '#9DB6D7',
          400: '#83A3CB',
          500: '#6A90BE',
          600: '#517CB2',
          700: '#3869A6',
          800: '#1E5699',
          900: '#17477D',
          950: '#133863',
        },
        jade: {
          DEFAULT: gem.jade,      // = jade-700
          soft: gem.jadeSoft,     // = jade-50
          50: '#E6F4EF',
          100: '#CDE2D5',
          200: '#B3D0BE',
          300: '#9ABEA7',
          400: '#80AC91',
          500: '#669B7C',
          600: '#4C8A67',
          700: '#1F7A5C',
          800: '#206442',
          900: '#105031',
          950: '#003C22',
        },
        /* Spread Tailwind's own amber scale first: amber-50..950 stay
         * available for the AQI/WBGT data ramps that already use them.
         * The named keys below are the brand's Amber. */
        amber: {
          ...colors.amber,
          DEFAULT: gem.amber,
          brand: gem.amber,
          hover: gem.amberHover,
          soft: gem.amberSoft,
          on: gem.onAmber,
        },
        quartz: {
          DEFAULT: gem.quartz,
          border: gem.quartzBorder,
        },
        mica: {
          DEFAULT: gem.mica,
          muted: gem.micaMuted,
          earth: gem.earthDark,
        },

        /* ---- Semantic roles ----
         * These read from the CSS variables in brand-tokens.css, so they
         * flip between the light and dark themes. Prefer these over a gem
         * name whenever the colour expresses a ROLE rather than the brand
         * constant itself — this is what makes dark mode work. */
        ink: {
          DEFAULT: v('--text-primary-rgb'),
          secondary: v('--text-secondary-rgb'),
          muted: v('--text-muted-rgb'),
          inverse: v('--text-inverse-rgb'),
        },
        surface: {
          page: v('--surface-page-rgb'),
          card: v('--surface-card-rgb'),
          subtle: v('--surface-subtle-rgb'),
          editorial: v('--surface-editorial-rgb'),
          info: v('--surface-info-rgb'),
          positive: v('--surface-positive-rgb'),
          warning: v('--surface-warning-rgb'),
        },
        hairline: {
          DEFAULT: v('--border-default-rgb'),
          strong: v('--border-strong-rgb'),
        },
        accent: {
          DEFAULT: v('--accent-rgb'),
        },

        /* ---- Telemetry semantics. Retain these meanings everywhere. ----
         * Hue carries the meaning; lightness adapts to the theme.
         * Always pair with text, icon or pattern; never colour alone. */
        signal: {
          heat: v('--signal-heat-rgb'),
          air: v('--signal-air-rgb'),
          green: v('--signal-green-space-rgb'),
          place: v('--signal-place-rgb'),
        },

        /* ---- ECO World pillar identities ---- */
        pillar: {
          governix: gem.neelamDeep,
          businix: gem.mica,
          businixAccent: gem.jade,
          innovix: gem.amber,
          wellnix: gem.jade,
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        body: ['var(--font-inter)', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        heading: ['var(--font-manrope)', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        hero: ['clamp(2.25rem, 5vw, 4rem)', { lineHeight: '1.15' }],
      },
      lineHeight: {
        heading: '1.25',
        body: '1.6',
      },
      borderRadius: {
        button: 'var(--radius-button)',
        card: 'var(--radius-card)',
        panel: 'var(--radius-panel)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        dropdown: 'var(--shadow-dropdown)',
      },
      ringColor: {
        focus: v('--focus-ring-rgb'),
      },
      maxWidth: {
        content: 'var(--content-max)',
      },
    },
  },
  plugins: [],
};
