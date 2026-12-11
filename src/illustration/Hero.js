import { hero as renderHome } from "../components/hero.js";

// 由插画解码器决定本次首图。静态 img 不抢先绘出半张下载中的 JPEG。
export const hero = () => renderHome({ deferGalleryImage: true });
