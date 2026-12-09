import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{js,ts,jsx,tsx,mdx}",
		"./components/**/*.{js,ts,jsx,tsx,mdx}",
		"./app/**/*.{js,ts,jsx,tsx,mdx}",
	],
	theme: {
		extend: {
			colors: {
				background: "hsl(var(--background))",
				foreground: "hsl(var(--foreground))",
				card: {
					DEFAULT: "hsl(var(--card))",
					foreground: "hsl(var(--card-foreground))"
				},
				popover: {
					DEFAULT: "hsl(var(--popover))",
					foreground: "hsl(var(--popover-foreground))"
				},
				primary: {
					DEFAULT: "hsl(var(--primary))",
					foreground: "hsl(var(--primary-foreground))"
				},
				secondary: {
					DEFAULT: "hsl(var(--secondary))",
					foreground: "hsl(var(--secondary-foreground))"
				},
				muted: {
					DEFAULT: "hsl(var(--muted))",
					foreground: "hsl(var(--muted-foreground))"
				},
				accent: {
					DEFAULT: "hsl(var(--accent))",
					foreground: "hsl(var(--accent-foreground))"
				},
				destructive: {
					DEFAULT: "hsl(var(--destructive))",
					foreground: "hsl(var(--destructive-foreground))"
				},
				border: "hsl(var(--border))",
				input: "hsl(var(--input))",
				ring: "hsl(var(--ring))",
				chart: {
					'1': "hsl(var(--chart-1))",
					'2': "hsl(var(--chart-2))",
					'3': "hsl(var(--chart-3))",
					'4': "hsl(var(--chart-4))",
					'5': "hsl(var(--chart-5))"
				}
			},
			borderRadius: {
				lg: "var(--radius)",
				md: "calc(var(--radius) - 2px)",
				sm: "calc(var(--radius) - 4px)"
			},
			keyframes: {
				'hero-rise': {
					from: { opacity: '0', transform: 'translateY(22px)' },
					to: { opacity: '1', transform: 'translateY(0)' },
				},
				'hero-card': {
					from: { opacity: '0', transform: 'scale(0.9) rotate(3deg)' },
					to: { opacity: '1', transform: 'scale(1) rotate(0deg)' },
				},
				inputs: {
					'0%, 100%': { width: '0' },
					'10%, 90%': { width: '58px' },
					'30%, 70%': { width: '215px', maxWidth: 'max-content' },
				},
				cursor: {
					'50%': { borderRightColor: 'transparent' },
				},
				blinking: {
					'20%, 80%': { transform: 'scaleY(1)' },
					'50%': { transform: 'scaleY(0)' },
				},
				'accordion-down': {
					from: { height: '0' },
					to: { height: 'var(--radix-accordion-content-height)' }
				},
				'accordion-up': {
					from: { height: 'var(--radix-accordion-content-height)' },
					to: { height: '0' }
				}
			},
			animation: {
				'hero-rise': 'hero-rise 0.65s ease-out both',
				'hero-card': 'hero-card 0.8s ease-out 0.2s both',
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				"inputs": 'inputs 8s steps(22) infinite',
				"cursor": 'cursor 0.5s step-end infinite alternate, blinking 0.5s infinite',
			},
			fontFamily: {
				tdb: ["var(--tdb)"]
			}
		}
	},
	// eslint-disable-next-line
	plugins: [require("tailwindcss-animate"),
		plugin(function ({ addVariant }: any) {
			addVariant("dark", "&.dark, &.blue"); // `.blue` is the dark theme
			addVariant("blue", "&.dark, &.blue"); // `.blue` is the dark theme
		  })
	],
} satisfies Config;
