// @ts-check
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

// The landing is src/pages/index.astro. Starlight stays set up for the documentation, which has no pages yet.
export default defineConfig({
	integrations: [
		starlight({
			title: "Ragson docs",
			description: "Compare RAG pipelines on one test set.",
			logo: { dark: "./src/assets/ragson-logo-on-dark.svg", light: "./src/assets/ragson-logo-on-light.svg", replacesTitle: true },
			favicon: "/brand/favicon.svg",
			social: [{ icon: "github", label: "GitHub", href: "https://github.com/i-have-a-noctule/ragson" }],
			customCss: ["./src/styles/docs.css"],
		}),
	],
});
