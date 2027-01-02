import test from "node:test";
import assert from "node:assert/strict";
import { articles } from "../app/blog/articles.ts";

test("all published guides have valid internal links and useful source references", () => {
  const slugs = new Set(articles.map(article => article.slug));
  assert.equal(slugs.size, articles.length);
  for (const article of articles) {
    const prose = [article.title, article.description, ...article.sections.flatMap(section =>
      [section.heading, ...section.paragraphs, ...(section.steps ?? [])])].join(" ");
    assert.doesNotMatch(prose + JSON.stringify(article.sources), /[—–]/u, article.slug);
    for (const [, slug] of prose.matchAll(/\]\(\/blog\/([a-z-]+)\)/g)) assert(slugs.has(slug), slug);
    for (const slug of article.related) assert(slugs.has(slug) && slug !== article.slug, slug);
    assert(article.sources?.length >= 2, article.slug);
    assert.equal(new Set(article.sources.map(source => source.url)).size, article.sources.length);
    for (const source of article.sources) assert.equal(new URL(source.url).protocol, "https:");
  }
});
