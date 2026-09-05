import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const { db } = await import("../src/lib/db");
  const { DEMO_ACCOUNT_EMAIL } = await import("../src/lib/demo-account");
  const {
    activityTargetExists,
    addActivityComment,
    createCommunityPost,
    createProductComment,
    getActivitySocialSummary,
    listActivityActors,
    listActivityComments,
    toggleActivityReaction,
  } = await import("../src/lib/activity-social");
  const { getPublicActivity } = await import("../src/lib/activity");

  const tag = `activity-social-audit-${Date.now().toString(36)}`;
  let postId: string | null = null;
  let productCommentId: string | null = null;
  let cleanupError: Error | null = null;

  try {
    const [user, country, india] = await Promise.all([
      db.user.findUnique({
        where: { email: DEMO_ACCOUNT_EMAIL },
        select: { id: true, name: true, active: true, profilePublic: true },
      }),
      db.country.findUnique({
        where: { slug: "bd" },
        select: { id: true, slug: true, currencySymbol: true, active: true },
      }),
      db.country.findUnique({
        where: { slug: "in" },
        select: { id: true, slug: true, active: true },
      }),
    ]);
    assert(user?.active, `${DEMO_ACCOUNT_EMAIL} is missing or inactive; run the deterministic demo seed first`);
    assert(user.profilePublic, `${DEMO_ACCOUNT_EMAIL} must have a public demo profile for the visibility audit`);
    assert(country?.active, "The bd country is missing or inactive; run the deterministic demo seed first");
    assert(india?.active, "The in country is missing or inactive; run the deterministic demo seed first");

    const actors = await listActivityActors(user.id, country.id, country.slug);
    const personalActor = actors.find((actor) => actor.type === "USER" && actor.id === user.id);
    const shopActor = actors.find((actor) => actor.type === "SHOP" && actor.name === "Chaldal");
    const providerActor = actors.find((actor) => actor.type === "PROVIDER" && actor.name.startsWith("PRAN"));
    const indiaProviderActor = actors.find((actor) => actor.type === "PROVIDER" && actor.name.startsWith("Tata Consumer"));
    assert(personalActor, "The demo account is missing its personal social identity");
    assert(shopActor, "The demo account must own the active Chaldal shop identity");
    assert(providerActor, "The demo account must have the active approved PRAN provider identity");
    assert(indiaProviderActor?.countrySlug === "in", "The demo account must control a separate approved India provider identity");
    assert(actors.filter((actor) => actor.type === "SHOP").length === 1, "The demo account must deterministically own exactly one active BD shop identity");
    assert(actors.filter((actor) => actor.type === "PROVIDER").length === 2, "The demo account must deterministically have separate active approved BD and IN provider identities");

    const product = await db.product.findFirst({ where: { countryId: country.id, status: "ACTIVE" }, orderBy: { slug: "asc" }, select: { id: true } });
    assert(product, "An active BD product is required for the product-comment actor audit");
    const productComment = await createProductComment({ userId: user.id, productId: product.id, body: `${tag}: provider product comment`, actorType: providerActor.type, actorId: providerActor.id });
    assert(productComment.ok, `Provider product comment failed: ${"error" in productComment ? productComment.error : "unknown error"}`);
    productCommentId = productComment.comment.id;
    assert(productComment.comment.actor.type === "PROVIDER" && productComment.comment.actor.id === providerActor.id, "Product discussion did not return the selected provider identity");
    const storedProductComment = await db.comment.findUnique({ where: { id: productCommentId } });
    assert(storedProductComment?.userId === user.id && storedProductComment.actorProviderId === providerActor.id && storedProductComment.actorShopId === null, "Product comment did not retain accountable user and provider actor in PostgreSQL");

    const foreignShop = await db.shop.findFirst({
      where: { countryId: country.id, ownerId: { not: user.id }, status: "ACTIVE" },
      select: { id: true },
    });
    assert(foreignShop, "A foreign active shop is required for the actor authorization audit");
    const unauthorized = await createCommunityPost(
      user.id,
      country.id,
      country.slug,
      `${tag}: unauthorized shop actor`,
      "SHOP",
      foreignShop.id,
    );
    assert(!unauthorized.ok && unauthorized.status === 403, "Posting as another account's shop did not fail with 403");
    assert(await db.communityPost.count({ where: { body: { contains: `${tag}: unauthorized` } } }) === 0, "An unauthorized actor post reached PostgreSQL");

    const crossCountry = await createCommunityPost(
      user.id,
      india.id,
      india.slug,
      `${tag}: cross-country provider actor`,
      providerActor.type,
      providerActor.id,
    );
    assert(!crossCountry.ok && crossCountry.status === 403, "Using a BD provider identity in another country did not fail with 403");
    assert(await db.communityPost.count({ where: { body: { contains: `${tag}: cross-country` } } }) === 0, "A cross-country actor post reached PostgreSQL");

    const created = await createCommunityPost(
      user.id,
      country.id,
      country.slug,
      `${tag}: fresh market observation`,
      providerActor.type,
      providerActor.id,
    );
    assert(created.ok, `Community post creation failed: ${"error" in created ? created.error : "unknown error"}`);
    postId = created.post.id;

    const storedPost = await db.communityPost.findUnique({ where: { id: postId } });
    assert(storedPost?.body.includes(tag), "Community post was not persisted in PostgreSQL");
    assert(storedPost.actorType === "PROVIDER" && storedPost.actorProviderId === providerActor.id && storedPost.actorShopId === null, "Provider actor ownership was not persisted with the accountable user");
    assert(await activityTargetExists(country.id, "POST", postId), "Visible community post was not recognized as an activity target");

    const publicFeed = await getPublicActivity(country.id, country.slug, country.currencySymbol, 200, user.id);
    const publicPost = publicFeed.find((item) => item.targetType === "POST" && item.targetId === postId);
    assert(publicPost?.detail.includes(tag), "Visible community post did not appear in the public Pulse feed");
    assert(publicPost.actor === providerActor.name && publicPost.actorHref === providerActor.href, "Public Pulse did not attribute the post to the selected provider identity");
    assert(publicPost.actor !== user.name && !("user" in publicPost), "Public Pulse leaked the underlying operator for a provider post");
    assert(publicPost.social.comments === 0 && publicPost.social.viewerReactions.length === 0, "New post did not start with an empty social summary");

    const addedComment = await addActivityComment({
      userId: user.id,
      countryId: country.id,
      targetType: "POST",
      targetId: postId,
      body: `${tag}: useful context`,
      countrySlug: country.slug,
      actorType: indiaProviderActor.type,
      actorId: indiaProviderActor.id,
    });
    assert(addedComment.ok, `Activity comment creation failed: ${"error" in addedComment ? addedComment.error : "unknown error"}`);
    const comments = await listActivityComments("POST", postId, country.slug);
    const publicComment = comments.find((comment) => comment.id === addedComment.comment.id && comment.body.includes(tag));
    assert(publicComment, "Persisted activity comment was not returned by the public thread query");
    assert(publicComment.actor.type === "PROVIDER" && publicComment.actor.id === indiaProviderActor.id && publicComment.actor.href?.startsWith("/in/"), "Public BD thread did not retain the selected India provider identity and country profile URL");
    assert(!("user" in publicComment) && !("userId" in publicComment), "Public thread leaked the underlying operator for a provider comment");
    assert(await db.activityComment.count({ where: { id: addedComment.comment.id } }) === 1, "Activity comment was not persisted exactly once");

    let summary = await getActivitySocialSummary("POST", postId, user.id);
    assert(summary.comments === 1, `Expected one visible comment, found ${summary.comments}`);
    assert(summary.viewerReactions.length === 0, "New activity thread unexpectedly had a viewer reaction");

    const liked = await toggleActivityReaction({
      userId: user.id,
      countryId: country.id,
      targetType: "POST",
      targetId: postId,
      kind: "LIKE",
      actorType: indiaProviderActor.type,
      actorId: indiaProviderActor.id,
    });
    assert(liked.ok, `LIKE reaction creation failed: ${"error" in liked ? liked.error : "unknown error"}`);
    assert(liked.summary.viewerReactions.length === 1 && liked.summary.viewerReactions.includes("LIKE") && liked.summary.reactions.LIKE === 1, "LIKE reaction was not reflected in the social summary");
    assert(await db.activityReaction.count({ where: { targetType: "POST", targetId: postId, userId: user.id } }) === 1, "LIKE reaction was not persisted exactly once");
    const storedLike = await db.activityReaction.findFirst({ where: { targetType: "POST", targetId: postId, userId: user.id, kind: "LIKE" } });
    assert(storedLike?.actorProviderId === indiaProviderActor.id, "Cross-country selected provider identity was not persisted on the reaction");

    const helpful = await toggleActivityReaction({
      userId: user.id,
      countryId: country.id,
      targetType: "POST",
      targetId: postId,
      kind: "HELPFUL",
      actorType: providerActor.type,
      actorId: providerActor.id,
    });
    assert(helpful.ok, `HELPFUL reaction creation failed: ${"error" in helpful ? helpful.error : "unknown error"}`);
    assert(helpful.summary.viewerReactions.includes("LIKE") && helpful.summary.viewerReactions.includes("HELPFUL"), "Independent reaction types were not retained together");
    assert(helpful.summary.reactions.LIKE === 1 && helpful.summary.reactions.HELPFUL === 1, "Multiple reaction counters were not independently reflected");
    assert(await db.activityReaction.count({ where: { targetType: "POST", targetId: postId, userId: user.id } }) === 2, "Two independent reaction types were not persisted as two canonical rows");

    const removed = await toggleActivityReaction({
      userId: user.id,
      countryId: country.id,
      targetType: "POST",
      targetId: postId,
      kind: "HELPFUL",
      actorType: providerActor.type,
      actorId: providerActor.id,
    });
    assert(removed.ok, `Reaction toggle-off failed: ${"error" in removed ? removed.error : "unknown error"}`);
    assert(removed.summary.viewerReactions.length === 1 && removed.summary.viewerReactions.includes("LIKE") && removed.summary.reactions.HELPFUL === 0, "Toggling HELPFUL removed or corrupted the independent LIKE reaction");
    assert(await db.activityReaction.count({ where: { targetType: "POST", targetId: postId, userId: user.id } }) === 1, "Toggled-off HELPFUL reaction did not leave exactly the independent LIKE row");

    const unliked = await toggleActivityReaction({
      userId: user.id,
      countryId: country.id,
      targetType: "POST",
      targetId: postId,
      kind: "LIKE",
      actorType: indiaProviderActor.type,
      actorId: indiaProviderActor.id,
    });
    assert(unliked.ok, `LIKE toggle-off failed: ${"error" in unliked ? unliked.error : "unknown error"}`);
    assert(unliked.summary.viewerReactions.length === 0 && unliked.summary.reactions.LIKE === 0, "Toggling LIKE off did not leave an empty viewer reaction set");
    assert(await db.activityReaction.count({ where: { targetType: "POST", targetId: postId, userId: user.id } }) === 0, "Toggled-off LIKE reaction remained in PostgreSQL");

    const invalidTargetId = `${tag}-missing`;
    const invalidComment = await addActivityComment({
      userId: user.id,
      countryId: country.id,
      targetType: "POST",
      targetId: invalidTargetId,
      body: "This must not be persisted",
    });
    assert(!invalidComment.ok && invalidComment.status === 404, "Commenting on a missing target did not fail with 404");
    const invalidReaction = await toggleActivityReaction({
      userId: user.id,
      countryId: country.id,
      targetType: "POST",
      targetId: invalidTargetId,
      kind: "LIKE",
    });
    assert(!invalidReaction.ok && invalidReaction.status === 404, "Reacting to a missing target did not fail with 404");
    assert(await db.activityComment.count({ where: { targetType: "POST", targetId: invalidTargetId } }) === 0, "Invalid-target comment reached PostgreSQL");
    assert(await db.activityReaction.count({ where: { targetType: "POST", targetId: invalidTargetId } }) === 0, "Invalid-target reaction reached PostgreSQL");

    await db.communityPost.update({ where: { id: postId }, data: { status: "HIDDEN" } });
    assert(!await activityTargetExists(country.id, "POST", postId), "Hidden community post remained an interactive public target");
    const hiddenFeed = await getPublicActivity(country.id, country.slug, country.currencySymbol, 200, user.id);
    assert(!hiddenFeed.some((item) => item.targetType === "POST" && item.targetId === postId), "Hidden community post remained in the public Pulse feed");

    summary = await getActivitySocialSummary("POST", postId, user.id);
    assert(summary.comments === 1, "Hiding the source post destroyed its persisted discussion before cleanup");

    console.log("PASS one demo account exposes personal and separate country-level shop/provider identities");
    console.log("PASS actor authorization rejected foreign and cross-country identities without persistence");
    console.log("PASS provider post persisted and public Pulse redacted the accountable operator");
    console.log("PASS cross-country provider comment persisted and public thread redacted the accountable operator");
    console.log("PASS product discussion persisted the same server-validated provider identity");
    console.log("PASS cross-country actor reactions and multiple reaction kinds coexisted and toggled independently");
    console.log("PASS missing targets rejected comments and reactions without persistence");
    console.log("PASS hidden posts left the public feed and disabled further interaction");
  } finally {
    if (productCommentId) await db.comment.deleteMany({ where: { id: productCommentId } }).catch(() => {});
    if (postId) {
      await db.activityReaction.deleteMany({ where: { targetType: "POST", targetId: postId } }).catch(() => {});
      await db.activityComment.deleteMany({ where: { targetType: "POST", targetId: postId } }).catch(() => {});
      await db.communityPost.deleteMany({ where: { id: postId } }).catch(() => {});
      const residue = await Promise.all([
        db.activityReaction.count({ where: { targetType: "POST", targetId: postId } }),
        db.activityComment.count({ where: { targetType: "POST", targetId: postId } }),
        db.communityPost.count({ where: { id: postId } }),
      ]).catch(() => [-1, -1, -1]);
      if (residue.some((count) => count !== 0)) cleanupError = new Error(`Activity social audit cleanup failed: residue ${residue.join("/")}`);
    }
    await db.$disconnect();
    if (cleanupError) throw cleanupError;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
