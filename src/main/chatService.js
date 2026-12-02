const { gqlRequest } = require('./twitchApi');

const VOD_COMMENTS_SHA256 = 'b70a3591ff0f4e0313d126c6a1502d79a1c02baebb288227c582044aa76adf6a';

// Кэш глобальных смайлов и значков на время сессии приложения
let globalEmotesCache = null; // { bttv: [], ffz: [], seventv: [] }
let globalBadgesCache = null; // Map key -> badge

function normalizeUrl(url) {
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  return url;
}

async function fetchJsonSafe(url, timeoutMs = 8000) {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function mapBttvEmote(item, scopeLabel = 'BTTV') {
  if (!item || !item.id || !item.code) return null;
  return {
    code: item.code,
    provider: scopeLabel,
    url1x: `https://cdn.betterttv.net/emote/${item.id}/1x.webp`,
    url2x: `https://cdn.betterttv.net/emote/${item.id}/2x.webp`,
    zeroWidth: Boolean(item.modifier)
  };
}

function mapFfzEmote(item, scopeLabel = 'FFZ') {
  if (!item || !item.name) return null;
  const srcObj = item.animated || item.urls || {};
  const u1 = normalizeUrl(srcObj['1'] || srcObj['2'] || srcObj['4']);
  const u2 = normalizeUrl(srcObj['2'] || srcObj['4'] || srcObj['1']);
  if (!u1) return null;
  return {
    code: item.name,
    provider: scopeLabel,
    url1x: u1,
    url2x: u2 || u1,
    zeroWidth: Boolean(item.modifier)
  };
}

function map7tvEmote(item, scopeLabel = '7TV') {
  if (!item) return null;
  const code = item.name || item.data?.name;
  const rawHost = item.data?.host?.url;
  if (!code || !rawHost) return null;

  const hostUrl = normalizeUrl(rawHost);
  const isZeroWidth =
    ((Number(item.flags) || 0) & 1) === 1 || ((Number(item.data?.flags) || 0) & 256) === 256;

  return {
    code,
    provider: scopeLabel,
    url1x: `${hostUrl}/1x.webp`,
    url2x: `${hostUrl}/2x.webp`,
    zeroWidth: isZeroWidth
  };
}

/**
 * Загружает и кэширует глобальные наборы BTTV, FFZ, 7TV и значки Twitch
 */
async function ensureGlobalResources(authToken = '') {
  const tasks = [];

  if (!globalEmotesCache) {
    tasks.push(
      (async () => {
        const [bttvRaw, ffzRaw, stvRaw] = await Promise.all([
          fetchJsonSafe('https://api.betterttv.net/3/cached/emotes/global'),
          fetchJsonSafe('https://api.frankerfacez.com/v1/set/global'),
          fetchJsonSafe('https://7tv.io/v3/emote-sets/global')
        ]);

        const bttv = Array.isArray(bttvRaw)
          ? bttvRaw.map((e) => mapBttvEmote(e, 'BTTV')).filter(Boolean)
          : [];

        const ffz = [];
        if (ffzRaw && ffzRaw.sets) {
          const defaultSetIds = Array.isArray(ffzRaw.default_sets)
            ? ffzRaw.default_sets
            : Object.keys(ffzRaw.sets);
          for (const setId of defaultSetIds) {
            const emoticons = ffzRaw.sets[setId]?.emoticons || [];
            for (const emo of emoticons) {
              const mapped = mapFfzEmote(emo, 'FFZ');
              if (mapped) ffz.push(mapped);
            }
          }
        }

        const seventv = Array.isArray(stvRaw?.emotes)
          ? stvRaw.emotes.map((e) => map7tvEmote(e, '7TV')).filter(Boolean)
          : [];

        globalEmotesCache = { bttv, ffz, seventv };
      })()
    );
  }

  if (!globalBadgesCache) {
    tasks.push(
      (async () => {
        try {
          const res = await gqlRequest(
            {
              query: `query {
                badges {
                  setID
                  version
                  title
                  image1x: imageURL(size: NORMAL)
                  image2x: imageURL(size: DOUBLE)
                }
              }`
            },
            authToken
          );
          const map = {};
          for (const b of res?.data?.badges || []) {
            if (b.setID && b.version && b.image1x) {
              map[`${b.setID}:${b.version}`] = {
                image1x: b.image1x,
                image2x: b.image2x || b.image1x,
                title: b.title || b.setID
              };
            }
          }
          globalBadgesCache = map;
        } catch {
          globalBadgesCache = {};
        }
      })()
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}

/**
 * Загружает глобальные + канальные смайлики BTTV, FFZ, 7TV и значки канала
 */
async function getChannelChatResources({ channelId, channelLogin, authToken = '' }) {
  await ensureGlobalResources(authToken);

  let resolvedChannelId = channelId ? String(channelId) : '';

  // Если ID канала почему-то не пришёл, но есть login — узнаём через GQL
  if (!resolvedChannelId && channelLogin) {
    try {
      const uRes = await gqlRequest(
        {
          query: `query($login: String!) { user(login: $login) { id } }`,
          variables: { login: channelLogin }
        },
        authToken
      );
      resolvedChannelId = uRes?.data?.user?.id || '';
    } catch {
      // ignore
    }
  }

  const [bttvChRaw, ffzChRaw, stvChRaw, chBadgesRes] = resolvedChannelId
    ? await Promise.all([
        fetchJsonSafe(`https://api.betterttv.net/3/cached/users/twitch/${resolvedChannelId}`),
        fetchJsonSafe(`https://api.frankerfacez.com/v1/room/id/${resolvedChannelId}`),
        fetchJsonSafe(`https://7tv.io/v3/users/twitch/${resolvedChannelId}`),
        channelLogin
          ? gqlRequest(
              {
                query: `query($login: String!) {
                  user(login: $login) {
                    broadcastBadges {
                      setID
                      version
                      title
                      image1x: imageURL(size: NORMAL)
                      image2x: imageURL(size: DOUBLE)
                    }
                  }
                }`,
                variables: { login: channelLogin }
              },
              authToken
            ).catch(() => null)
          : Promise.resolve(null)
      ])
    : [null, null, null, null];

  const bttvChannel = [];
  if (bttvChRaw) {
    const combined = [
      ...(Array.isArray(bttvChRaw.channelEmotes) ? bttvChRaw.channelEmotes : []),
      ...(Array.isArray(bttvChRaw.sharedEmotes) ? bttvChRaw.sharedEmotes : [])
    ];
    for (const e of combined) {
      const mapped = mapBttvEmote(e, 'BTTV');
      if (mapped) bttvChannel.push(mapped);
    }
  }

  const ffzChannel = [];
  if (ffzChRaw && ffzChRaw.sets) {
    for (const setObj of Object.values(ffzChRaw.sets)) {
      for (const emo of setObj?.emoticons || []) {
        const mapped = mapFfzEmote(emo, 'FFZ');
        if (mapped) ffzChannel.push(mapped);
      }
    }
  }

  const stvChannel = Array.isArray(stvChRaw?.emote_set?.emotes)
    ? stvChRaw.emote_set.emotes.map((e) => map7tvEmote(e, '7TV')).filter(Boolean)
    : [];

  // Собираем единую карту смайлов с приоритетом: Global (BTTV -> FFZ -> 7TV) -> Channel (BTTV -> FFZ -> 7TV)
  const emotes = {};
  const orderedLists = [
    globalEmotesCache?.bttv || [],
    globalEmotesCache?.ffz || [],
    globalEmotesCache?.seventv || [],
    bttvChannel,
    ffzChannel,
    stvChannel
  ];

  for (const list of orderedLists) {
    for (const emo of list) {
      emotes[emo.code] = emo;
    }
  }

  const badges = { ...(globalBadgesCache || {}) };
  for (const b of chBadgesRes?.data?.user?.broadcastBadges || []) {
    if (b.setID && b.version && b.image1x) {
      badges[`${b.setID}:${b.version}`] = {
        image1x: b.image1x,
        image2x: b.image2x || b.image1x,
        title: b.title || b.setID
      };
    }
  }

  const counts = {
    bttv: (globalEmotesCache?.bttv?.length || 0) + bttvChannel.length,
    ffz: (globalEmotesCache?.ffz?.length || 0) + ffzChannel.length,
    seventv: (globalEmotesCache?.seventv?.length || 0) + stvChannel.length,
    channelBttv: bttvChannel.length,
    channelFfz: ffzChannel.length,
    channelSeventv: stvChannel.length,
    total: Object.keys(emotes).length
  };

  return {
    emotes,
    badges,
    counts
  };
}

/**
 * Загружает порцию сообщений чата VOD с указанной секунды
 */
async function fetchVodComments({ vodId, offsetSeconds = 0, authToken = '' }) {
  const safeOffset = Math.max(0, Math.floor(Number(offsetSeconds) || 0));

  const res = await gqlRequest(
    {
      operationName: 'VideoCommentsByOffsetOrCursor',
      variables: {
        videoID: String(vodId),
        contentOffsetSeconds: safeOffset
      },
      extensions: {
        persistedQuery: {
          version: 1,
          sha256Hash: VOD_COMMENTS_SHA256
        }
      }
    },
    authToken
  );

  const commentsObj = res?.data?.video?.comments;
  const edges = Array.isArray(commentsObj?.edges) ? commentsObj.edges : [];
  const hasNextPage = Boolean(commentsObj?.pageInfo?.hasNextPage);

  const comments = [];
  for (const edge of edges) {
    const node = edge?.node;
    if (!node || !node.id || !node.message) continue;

    comments.push({
      id: node.id,
      offset: Number(node.contentOffsetSeconds) || 0,
      author: node.commenter?.displayName || node.commenter?.login || 'Зритель',
      login: node.commenter?.login || '',
      color: node.message.userColor || null,
      badges: Array.isArray(node.message.userBadges)
        ? node.message.userBadges
            .filter((b) => b && b.setID && b.version)
            .map((b) => `${b.setID}:${b.version}`)
        : [],
      fragments: Array.isArray(node.message.fragments)
        ? node.message.fragments.map((f) => ({
            text: f?.text || '',
            emoteId: f?.emote?.emoteID || null
          }))
        : []
    });
  }

  return {
    comments,
    hasNextPage
  };
}

module.exports = {
  getChannelChatResources,
  fetchVodComments
};
