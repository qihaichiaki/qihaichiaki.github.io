import { initHeroCharacterGallery as mountGallery } from "./HomeGallery.js";
export { hero } from "./Hero.js";
export { initNebulaBackground } from "./Ambient.js";

export function initHeroCharacterGallery(sky) {
  const gallery = document.querySelector("[data-character-gallery]");
  const halo = document.createElement("div");
  halo.className = "echo";
  halo.setAttribute("aria-hidden", "true");
  gallery.closest(".hero").prepend(halo);
  // 将新旧两幅画之间的插值用作画外的环境光。
  function sync() {
    for (const name of ["near","far","side"]) {
      const color = gallery.style.getPropertyValue("--living-"+name+"-colour");
      if (color && halo.style.getPropertyValue("--"+name) !== color) halo.style.setProperty("--"+name,color);
    }
  }
  const colours = new MutationObserver(sync);
  colours.observe(gallery, {attributes:true,attributeFilter:["style"]});
  const dispose = mountGallery(undefined, {sky});
  return () => {
    colours.disconnect();
    halo.remove();
    dispose();
  };
}
