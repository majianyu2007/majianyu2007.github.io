<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:value-of select="/rss/channel/title"/> — RSS 订阅源</title>
        <style>
          :root {
            color-scheme: light dark;
            --bg: #fdfcf8;
            --card: #f6f4ee;
            --fg: #181817;
            --muted: #66645f;
            --border: #dfddd5;
            --crimson: #b53a3d;
            --gold: #b5833a;
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --bg: #121211;
              --card: #1b1b19;
              --fg: #eeede9;
              --muted: #aaa8a2;
              --border: #363530;
              --crimson: #e37477;
              --gold: #e0b46e;
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            background: var(--bg);
            color: var(--fg);
            font-family: "Source Serif 4", "LXGW WenKai", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", Georgia, serif;
            line-height: 1.75;
            -webkit-font-smoothing: antialiased;
          }
          .wrap {
            max-width: 48rem;
            margin: 0 auto;
            padding: 2.5rem 1.25rem 4rem;
          }
          .banner {
            border: 1px dashed var(--crimson);
            border-radius: 12px 6px 14px 7px / 6px 13px 7px 12px;
            background: var(--card);
            padding: 1rem 1.25rem;
            margin-bottom: 2rem;
            font-size: 0.92rem;
            color: var(--muted);
          }
          .banner strong {
            color: var(--crimson);
            font-weight: 600;
          }
          .banner a {
            color: var(--fg);
            text-underline-offset: 4px;
          }
          header {
            border-bottom: 1px solid var(--border);
            padding-bottom: 1.25rem;
            margin-bottom: 1.75rem;
          }
          .eyebrow {
            display: inline-block;
            font-size: 0.78rem;
            color: var(--crimson);
            border: 1px solid var(--crimson);
            border-radius: 999px;
            padding: 0.1rem 0.6rem;
            margin-bottom: 0.6rem;
          }
          h1 {
            margin: 0;
            font-size: 1.85rem;
            line-height: 1.3;
          }
          .desc {
            margin: 0.45rem 0 0;
            color: var(--muted);
            font-size: 0.96rem;
          }
          .actions {
            margin-top: 0.9rem;
            display: flex;
            flex-wrap: wrap;
            gap: 0.75rem;
            font-size: 0.86rem;
          }
          .actions a {
            color: var(--fg);
            text-decoration: none;
            border: 1px solid var(--border);
            border-radius: 8px;
            padding: 0.28rem 0.75rem;
            background: var(--card);
          }
          .actions a:hover {
            border-color: var(--crimson);
            color: var(--crimson);
          }
          .list {
            list-style: none;
            margin: 0;
            padding: 0;
            display: grid;
            gap: 1rem;
          }
          .item {
            border: 1px solid var(--border);
            border-radius: 10px 6px 12px 7px / 6px 11px 7px 10px;
            background: var(--card);
            padding: 1rem 1.15rem;
          }
          .item-title {
            margin: 0;
            font-size: 1.08rem;
            line-height: 1.45;
          }
          .item-title a {
            color: var(--fg);
            text-decoration: none;
          }
          .item-title a:hover {
            color: var(--crimson);
            text-decoration: underline;
            text-underline-offset: 4px;
          }
          .item-date {
            margin-top: 0.25rem;
            font-size: 0.78rem;
            color: var(--muted);
            font-variant-numeric: tabular-nums;
          }
          .item-desc {
            margin: 0.5rem 0 0;
            font-size: 0.9rem;
            color: var(--muted);
          }
          footer {
            margin-top: 2.5rem;
            padding-top: 1rem;
            border-top: 1px dashed var(--border);
            font-size: 0.8rem;
            color: var(--muted);
            text-align: center;
          }
        </style>
      </head>
      <body>
        <main class="wrap">
          <div class="banner">
            <strong>这是一份 RSS 全文订阅源。</strong>
            复制浏览器地址栏链接并粘贴到任意 RSS 阅读器（如 Follow、NetNewsWire、Inoreader、Feedly），即可持续接收更新；也可以前往
            <a href="/rss/">订阅与通知中心</a> 一键复制或开启浏览器新文章提醒。
          </div>

          <header>
            <span class="eyebrow">RSS 2.0 · 全文输出</span>
            <h1><xsl:value-of select="/rss/channel/title"/></h1>
            <p class="desc"><xsl:value-of select="/rss/channel/description"/></p>
            <div class="actions">
              <a href="/">回到博客主页 →</a>
              <a href="/rss/">订阅与 PWA 设置</a>
              <a href="/posts/">全部文章</a>
            </div>
          </header>

          <ol class="list">
            <xsl:for-each select="/rss/channel/item">
              <li class="item">
                <h2 class="item-title">
                  <a>
                    <xsl:attribute name="href">
                      <xsl:value-of select="link"/>
                    </xsl:attribute>
                    <xsl:value-of select="title"/>
                  </a>
                </h2>
                <div class="item-date">
                  <xsl:value-of select="substring(pubDate, 1, 16)"/>
                </div>
                <xsl:if test="description != ''">
                  <p class="item-desc">
                    <xsl:value-of select="description"/>
                  </p>
                </xsl:if>
              </li>
            </xsl:for-each>
          </ol>

          <footer>
            共收录最近 <xsl:value-of select="count(/rss/channel/item)"/> 篇文章 · 由 <xsl:value-of select="/rss/channel/title"/> 提供
          </footer>
        </main>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
