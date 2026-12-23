import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, LazyMotion, domAnimation, m } from "motion/react";

const stageMode =
  "(min-width:800px) and (min-height:560px) and (prefers-reduced-motion:no-preference)";

function useActiveChapter(section, chapters) {
  const [active, setActive] = useState(null);
  useEffect(() => {
    const mode = window.matchMedia(stageMode);
    let pending = 0;
    const update = () => {
      pending = 0;
      if (!mode.matches) return;
      const readingLine = window.innerHeight * 0.51;
      let next = 0;
      chapters.forEach((chapter, index) => {
        if (chapter.getBoundingClientRect().top <= readingLine) next = index;
      });
      setActive(next);
    };
    const schedule = () => {
      if (!pending && mode.matches) pending = requestAnimationFrame(update);
    };
    const syncMode = () => {
      if (mode.matches) {
        section.classList.add("is-enhanced");
        update();
      } else {
        section.classList.remove("is-enhanced");
        setActive(null);
      }
    };
    mode.addEventListener("change", syncMode);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    // The first hero photo can change layout as the page settles.
    window.addEventListener("load", schedule, { once: true });
    syncMode();
    return () => {
      cancelAnimationFrame(pending);
      mode.removeEventListener("change", syncMode);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("load", schedule);
      section.classList.remove("is-enhanced");
    };
  }, [section, chapters]);
  return active;
}

function Story({ section, chapters, photos }) {
  const active = useActiveChapter(section, chapters);
  const photo = active === null ? null : photos[active];
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        {photo && (
          <m.figure
            key={photo.src}
            data-frame={active}
            className="story-frame story-motion-frame"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -7 }}
            transition={{ duration: 0.24, ease: [0.22, 0.61, 0.36, 1] }}
          >
            <img
              src={photo.src}
              alt=""
              width="2200"
              height="1380"
              decoding="async"
            />
          </m.figure>
        )}
      </AnimatePresence>
    </LazyMotion>
  );
}

const section = document.querySelector("[data-story]");
const stage = section?.querySelector("[data-story-stage]");
if (stage) {
  const chapters = [...section.querySelectorAll(".story-chapter")];
  const photos = chapters.map((chapter) =>
    chapter.querySelector(".story-frame img"),
  );
  if (chapters.length && photos.every(Boolean)) {
    createRoot(stage).render(
      <Story section={section} chapters={chapters} photos={photos} />,
    );
  }
}
