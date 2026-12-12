import { icon } from "../lib/icons.js";

export function hero({ deferGalleryImage = false } = {}) {
  const initialImage = deferGalleryImage ? "" : 'src="./assets/img/1784769503774.jpeg"';
  return `
      <section class="hero">
        <div class="sky-layer"></div>
        <div class="hero-shell">
          <div class="hero-copy">
            <p class="kicker">QIHAI / PERSONAL SITE</p>
            <h1>qihai的世界</h1>
            <p class="lead">写代码，也写些随记。</p>
            <div class="hero-actions">
              <a class="btn btn-main" id="read-notes" href="./blog.html">读随记</a>
              <a class="btn btn-sub" href="#works">近期代码</a>
            </div>
          </div>

          <button
            class="hero-character-gallery"
            data-character-gallery
            type="button"
            aria-label="切换下一张插画，当前第 1 张，共 9 张"
          >
            <div class="hero-character-aura"></div>
            <div class="hero-character-stage">
              <div
                class="hero-character-layer is-active"
                data-character-layer
              >
                <img
                  class="hero-character-backdrop"
                  data-character-backdrop
                  ${initialImage}
                  alt=""
                  decoding="async"
                  draggable="false"
                />
                <img
                  class="hero-character-image"
                  data-character-image
                  ${initialImage}
                  alt=""
                  decoding="async"
                  fetchpriority="high"
                  draggable="false"
                />
              </div>
              <div
                class="hero-character-layer"
                data-character-layer
              >
                <img
                  class="hero-character-backdrop"
                  data-character-backdrop
                  alt=""
                  decoding="async"
                  draggable="false"
                />
                <img
                  class="hero-character-image"
                  data-character-image
                  alt=""
                  decoding="async"
                  draggable="false"
                />
              </div>
              <span class="hero-character-dissolve"></span>
            </div>
          </button>
        </div>
        <a class="current" href="./tasks.html">
          <span lang="en">NOW</span><span class="current-title">进行中的事</span><i></i>
          <span class="current-link">任务板 ${icon("arrowRight")}</span>
        </a>
      </section>
  `;
}
