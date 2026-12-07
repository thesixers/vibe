import assert from "node:assert/strict";
import test from "node:test";
import { PathToRegex } from "../utils/core/handler.js";
import { RouteTrie } from "../utils/core/trie.js";

function dynamicRoute(path, label) {
  return {
    path,
    label,
    pathRegex: PathToRegex(path).pathRegex,
  };
}

test("PathToRegex treats static route characters as literals", () => {
  const regex = PathToRegex("/v1.0/users+admins").pathRegex;

  assert.ok(regex.test("/v1.0/users+admins"));
  assert.equal(regex.test("/v1x0/userssadmins"), false);
});

test("wildcard routes expose a consistent named wildcard parameter", () => {
  const result = PathToRegex("/files/*").pathRegex.exec("/files/images/avatar.png");

  assert.equal(result.groups.wildcard, "images/avatar.png");
});

test("trie precedence is static, then parameter, then wildcard", () => {
  const trie = new RouteTrie();
  const wildcard = dynamicRoute("/docs/*", "wildcard");
  const parameter = dynamicRoute("/docs/:slug", "parameter");
  const literal = dynamicRoute("/docs/guide", "literal");

  trie.insert("GET", wildcard.path, wildcard);
  trie.insert("GET", parameter.path, parameter);
  trie.insert("GET", literal.path, literal);

  assert.equal(trie.match("GET", "/docs/guide").route.label, "literal");
  assert.equal(trie.match("GET", "/docs/api").route.label, "parameter");
  assert.equal(
    trie.match("GET", "/docs/api/reference").route.label,
    "wildcard",
  );
});

test("trie returns parameter names from the selected route", () => {
  const trie = new RouteTrie();
  const byId = dynamicRoute("/users/:id/settings", "by-id");
  const bySlug = dynamicRoute("/users/:slug/posts", "by-slug");

  trie.insert("GET", byId.path, byId);
  trie.insert("GET", bySlug.path, bySlug);

  const result = trie.match("GET", "/users/hello-world/posts");
  assert.equal(result.route.label, "by-slug");
  assert.equal(result.params.slug, "hello-world");
});

test("trie uses the most recently registered equivalent dynamic route", () => {
  const trie = new RouteTrie();
  const byId = dynamicRoute("/products/:id", "by-id");
  const bySlug = dynamicRoute("/products/:slug", "by-slug");

  trie.insert("GET", byId.path, byId);
  trie.insert("GET", bySlug.path, bySlug);

  const result = trie.match("GET", "/products/launch-day");
  assert.equal(result.route.label, "by-slug");
  assert.equal(result.params.slug, "launch-day");
});
