// @ts-check
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

const SITE = "https://ragson.dev";
const SOCIAL_IMAGE = `${SITE}/brand/og-image.png`;
// The same words as the hero of the landing (src/pages/index.astro), which the social image shows.
const SOCIAL_IMAGE_ALT = "The Ragson logo above two bowler hats on marble pedestals: Test RAG pipelines for your documents in minutes, not days. Run them on the same questions. See which one is right most often, how fast it answers and what it costs.";

// The landing is src/pages/index.astro. Starlight renders the documentation in src/content/docs/.
// With site set, Starlight writes the canonical URLs, the Open Graph URL tags and sitemap-index.xml.
export default defineConfig({
	site: SITE,
	integrations: [
		starlight({
			title: "Ragson docs",
			description: "Run Ragson on your machine and compare RAG pipelines on one test set.",
			logo: { dark: "./src/assets/ragson-logo-on-dark.svg", light: "./src/assets/ragson-logo-on-light.svg", replacesTitle: true },
			favicon: "/brand/favicon.svg",
			head: [
				{ tag: "link", attrs: { rel: "icon", href: "/favicon.ico", sizes: "32x32" } },
				{ tag: "link", attrs: { rel: "apple-touch-icon", href: "/brand/apple-touch-icon.png" } },
				{ tag: "link", attrs: { rel: "manifest", href: "/site.webmanifest" } },
				{ tag: "meta", attrs: { property: "og:image", content: SOCIAL_IMAGE } },
				{ tag: "meta", attrs: { property: "og:image:width", content: "1200" } },
				{ tag: "meta", attrs: { property: "og:image:height", content: "630" } },
				{ tag: "meta", attrs: { property: "og:image:alt", content: SOCIAL_IMAGE_ALT } },
				{ tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
				{ tag: "meta", attrs: { name: "twitter:image", content: SOCIAL_IMAGE } },
				{ tag: "meta", attrs: { name: "twitter:image:alt", content: SOCIAL_IMAGE_ALT } },
			],
			social: [{ icon: "github", label: "GitHub", href: "https://github.com/i-have-a-noctule/ragson" }],
			customCss: ["./src/styles/docs.css"],
		}),
	],
});
