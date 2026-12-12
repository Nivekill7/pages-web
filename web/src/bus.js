// Mini bus d'événements (ex. : tâches reçues par le flux SSE global).
const abonnes = new Map();

export const bus = {
  on(nom, fn) {
    if (!abonnes.has(nom)) abonnes.set(nom, new Set());
    abonnes.get(nom).add(fn);
    return () => abonnes.get(nom)?.delete(fn);
  },
  emit(nom, donnees) {
    abonnes.get(nom)?.forEach((fn) => {
      try {
        fn(donnees);
      } catch (e) {
        console.error(e);
      }
    });
  },
};
