// Checklists par tier pour GT New Horizons (versions 2.7 / 2.8).
// Résumé, en nos mots, des pages du wiki officiel (wiki.gtnewhorizons.com), lues le 2026-12-11.
// verifie: true  = l'information est sur la page citée en source.
// verifie: false = règle générale de GregTech, PAS confirmée sur le wiki : à vérifier dans NEI en jeu.
// Les recettes changent d'une version de GT:NH à l'autre : NEI (touche R / U sur un objet) fait foi.
// Les « id » servent à enregistrer les cases cochées : ne jamais les renommer.

const W = 'https://wiki.gtnewhorizons.com/wiki/';
const SRC = {
  tier: `${W}Tier`,
  vapeur: `${W}Steam_Age`,
  bbf: `${W}Bricked_Blast_Furnace`,
  lv: `${W}Low_Voltage_(LV)`,
  ebf: `${W}Electric_Blast_Furnace`,
  mv: `${W}Medium_Voltage_(MV)`,
  hv: `${W}High_Voltage_(HV)`,
  ev: `${W}Extreme_Voltage_(EV)`,
  circuits: `${W}Circuits`,
};

// Règle générale des machines GregTech à un bloc (non confirmée sur le wiki, voir NEI).
const RECETTE_MACHINE = (tier, coque, cable) => [
  `Coque de machine ${tier} (${coque})`,
  `Composants ${tier} selon la machine : moteurs, pistons, pompes, bras robots, convoyeurs`,
  `Circuits de tier ${tier}`,
  `Câbles ${cable}`,
];

export const TIERS = [
  {
    id: 'vapeur', nom: 'Vapeur', court: 'Vapeur', tension: 'Vapeur (2 L de vapeur = 1 EU)', coque: 'Bronze', bobine: null, circuit: '—',
    but: 'Fabriquer son premier circuit électronique pour construire une turbine à vapeur et passer au LV.',
    source: SRC.vapeur,
  },
  {
    id: 'lv', nom: 'LV (Low Voltage)', court: 'LV', tension: '32 EU/t', coque: 'Acier', bobine: 'Cupronickel', circuit: 'Circuit électronique',
    but: 'Produire les circuits en série, puis gallium, arsenic et aluminium pour passer au MV.',
    source: SRC.lv,
  },
  {
    id: 'mv', nom: 'MV (Medium Voltage)', court: 'MV', tension: '128 EU/t', coque: 'Aluminium', bobine: 'Kanthal', circuit: 'Circuit logique intégré (Integrated Logic Circuit)',
    but: 'Trois chantiers : acier inoxydable, polyéthylène automatisé et circuits HV.',
    source: SRC.mv,
  },
  {
    id: 'hv', nom: 'HV (High Voltage)', court: 'HV', tension: '512 EU/t', coque: 'Acier inoxydable', bobine: 'Nichrome', circuit: 'Circuit avancé (Advanced Circuit) ; la ligne Nano commence ici',
    but: 'Salle blanche, tour de distillation, titane et première fusée vers la Lune.',
    source: SRC.hv,
  },
  {
    id: 'ev', nom: 'EV (Extreme Voltage)', court: 'EV', tension: '2 048 EU/t', coque: 'Titane', bobine: 'TPV-Alloy (à vérifier)', circuit: 'Nano Assembly',
    but: 'Réseau ME (AE2), titane et tungstène en série, puis fusée de tier 2 vers Mars.',
    source: SRC.ev,
  },
  {
    id: 'iv', nom: 'IV (Insane Voltage)', court: 'IV', tension: '8 192 EU/t', coque: 'Acier au tungstène (tungstensteel)', bobine: 'HSS-G (à vérifier)', circuit: 'Nano Supercomputer',
    but: 'Chaîne d’assemblage (Assembly Line) et matériaux avancés (naquadah, osmium, HSS-S...).',
    source: SRC.tier,
  },
];

// type : objectif (ce qui ouvre le tier suivant), machine (à construire), procede (à automatiser).
export const LISTES = [
  // ---------------- Vapeur ----------------
  {
    id: 'vapeur.objectif', tier: 'vapeur', type: 'objectif', titre: 'Premier circuit électronique',
    but: 'Il permet la turbine à vapeur, donc l’électricité LV.', source: SRC.vapeur, verifie: true,
  },
  {
    id: 'vapeur.chaudiere', tier: 'vapeur', type: 'machine', titre: 'Chaudières à vapeur',
    but: 'Toute l’énergie de cet âge vient de la vapeur.',
    recette: [
      'Chaudière à charbon : 6 L de vapeur par tick',
      'Chaudière à charbon haute pression : 15 L par tick',
      'Chaudière à lave haute pression : 30 L par tick (15 lingots d’acier)',
      'Toujours prévoir l’eau : réservoir ou pompe, sinon la chaudière explose',
    ],
    source: SRC.vapeur, verifie: true,
  },
  {
    id: 'vapeur.machines', tier: 'vapeur', type: 'machine', titre: 'Machines à vapeur de base',
    but: 'Doubler les minerais et fabriquer plaques, tiges et alliages.',
    recette: [
      'Macérateur (doubler les minerais)',
      'Fondeur d’alliage (bronze, alliages)',
      'Marteau-pilon (Forge Hammer)',
      'Compresseur et extracteur',
      'Mélangeur',
      'Certaines existent en multibloc à vapeur (Steam Grinder, Steam Squasher...)',
    ],
    source: SRC.vapeur, verifie: true,
  },
  {
    id: 'vapeur.bbf', tier: 'vapeur', type: 'machine', titre: 'Haut fourneau en briques (Bricked Blast Furnace)',
    but: 'Le premier acier du jeu.',
    recette: [
      'Structure 3 × 3 × 4, contrôleur au centre de la face avant, 2e couche',
      '32 briques réfractaires, pas de trappes : on charge et vide à la main',
      'Coût total : 144 argile, 72 gypse, 72 calcite, 36 pierre, 36 sable de quartz (en poudre) et 28 plaques de fer',
      'Acier : 360 s avec du charbon, 240 s avec du coke',
      'Pollue (200 par seconde) : le placer loin de la base',
    ],
    source: SRC.bbf, verifie: true,
  },
  {
    id: 'vapeur.acier', tier: 'vapeur', type: 'procede', titre: 'Produire de l’acier en continu',
    but: 'Il faut 15 lingots pour la chaudière à lave, et beaucoup plus pour le LV.',
    recette: ['Plusieurs hauts fourneaux en briques côte à côte', 'Fer + charbon, ou mieux du coke (plus rapide)'],
    source: SRC.bbf, verifie: true,
  },
  {
    id: 'vapeur.caoutchouc', tier: 'vapeur', type: 'procede', titre: 'Caoutchouc',
    but: 'Pour isoler les câbles et faire les premiers circuits.',
    recette: ['Extracteur : résine collante ou boule de slime -> caoutchouc en poudre', 'Le séparateur à vapeur donne de la colle'],
    source: SRC.vapeur, verifie: true,
  },
  {
    id: 'vapeur.coke', tier: 'vapeur', type: 'machine', titre: 'Four à coke',
    but: 'Coke (meilleur combustible pour le haut fourneau) et créosote.',
    recette: ['Multibloc en briques de four à coke', 'Charbon -> coke + créosote'],
    source: SRC.vapeur, verifie: false,
  },

  // ---------------- LV ----------------
  {
    id: 'lv.objectif', tier: 'lv', type: 'objectif', titre: 'Gallium, arsenic et aluminium',
    but: 'Ce qui ouvre le MV, selon le wiki.',
    recette: [
      'Gallium : électrolyse de la sphalérite (environ 11 %)',
      'Arsenic : cobaltite dans l’EBF avec de l’oxygène',
      'Aluminium : 10 alumine + 5 cryolite -> 4 lingots (la recette efficace)',
    ],
    source: SRC.lv, verifie: true,
  },
  {
    id: 'lv.energie', tier: 'lv', type: 'machine', titre: 'Turbines à vapeur et tampon à batteries',
    but: 'Alimenter l’usine LV.',
    recette: [
      'Turbines à vapeur LV branchées sur les chaudières',
      'Tampon à batteries : 5 % de perte ; chaque batterie ajoute 2 A en entrée et 1 A en sortie',
      'Câble en étain : perd 1 EU par bloc et par ampère',
      'Câble en alliage de redstone sans perte : après l’EBF',
    ],
    source: SRC.lv, verifie: true,
  },
  {
    id: 'lv.prioritaires', tier: 'lv', type: 'machine', titre: 'Cintreuse (Bending Machine) et tréfileuse (Wiremill)',
    but: 'Les deux priorités du LV : plaques et fils bien moins chers.',
    recette: RECETTE_MACHINE('LV', 'acier', 'en étain'),
    source: SRC.lv, verifie: false,
  },
  {
    id: 'lv.assembleur', tier: 'lv', type: 'machine', titre: 'Assembleur LV',
    but: 'Circuits électroniques en lot, et multiblocs à vapeur moins chers.',
    recette: RECETTE_MACHINE('LV', 'acier', 'en étain'),
    source: SRC.lv, verifie: false,
  },
  {
    id: 'lv.chimie', tier: 'lv', type: 'machine', titre: 'Électrolyseur, réacteur chimique, extracteur de fluides',
    but: 'Premières chaînes chimiques. L’électrolyseur LV (32 EU/t) ne suffit pas pour l’argile en aluminium : il faut le MV.',
    recette: RECETTE_MACHINE('LV', 'acier', 'en étain'),
    source: SRC.lv, verifie: false,
  },
  {
    id: 'lv.ebf', tier: 'lv', type: 'machine', titre: 'Four à arc électrique (Electric Blast Furnace, EBF)',
    but: 'Acier rapide, aluminium, et tout ce qui demande de la chaleur.',
    recette: [
      'Structure 3 × 3 × 4, contrôleur en bas au centre de la face avant',
      '16 bobines sur les deux couches du milieu (cupronickel : 1 801 K)',
      'Boîtiers résistants à la chaleur (heat proof) en haut et en bas (Invar d’après NEI, à vérifier)',
      'En bas : trappe(s) d’énergie, trappe de maintenance, entrées et sorties',
      'En haut au centre : trappe silencieuse (muffler) ; sortie de gaz possible',
      'Acier : 1 000 K. Aluminium : 1 300 K',
      'Recettes à 120 EU/t (acier, aluminium) : deux trappes d’énergie LV (4 A LV = 1 A MV), donc 4 turbines ou un tampon à batteries',
    ],
    source: SRC.ebf, verifie: true,
  },
  {
    id: 'lv.circuits', tier: 'lv', type: 'procede', titre: 'Circuits électroniques en série',
    but: 'Objectif du LV : les circuits électroniques, puis les bons circuits (Good Electronic Circuit).',
    recette: ['Assembleur LV', 'Composants LV : moteur, piston, pompe, bras robot, capteur, émetteur'],
    source: SRC.lv, verifie: true,
  },
  {
    id: 'lv.petrole', tier: 'lv', type: 'procede', titre: 'Pétrole',
    but: 'Polyéthylène et carburant léger.',
    recette: ['Pomper du pétrole', 'Le distiller pour le polyéthylène et le light fuel'],
    source: SRC.lv, verifie: true,
  },
  {
    id: 'lv.batteries', tier: 'lv', type: 'procede', titre: 'Lithium et plomb',
    but: 'Pour les batteries.',
    source: SRC.lv, verifie: true,
  },

  // ---------------- MV ----------------
  {
    id: 'mv.objectif', tier: 'mv', type: 'objectif', titre: 'Acier inoxydable, polyéthylène, circuits HV',
    but: 'Les trois chantiers du MV, tous derrière l’EBF en kanthal et l’énergie MV.',
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.kanthal', tier: 'mv', type: 'machine', titre: 'EBF avec bobines en kanthal',
    but: 'Plus de chaleur : nécessaire pour l’inox et la suite.',
    recette: ['Remplacer les 16 bobines en cupronickel par des bobines en kanthal'],
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.electrolyseur', tier: 'mv', type: 'machine', titre: 'Électrolyseur avancé (MV)',
    but: 'Aluminium, oxygène et silicium (120 EU/t).',
    recette: RECETTE_MACHINE('MV', 'aluminium', 'MV (à vérifier dans NEI)'),
    source: SRC.mv, verifie: false,
  },
  {
    id: 'mv.circuits', tier: 'mv', type: 'machine', titre: 'Assembleur de circuits (Circuit Assembler)',
    but: 'Indispensable pour construire la salle blanche au HV.',
    recette: RECETTE_MACHINE('MV', 'aluminium', 'MV (à vérifier dans NEI)'),
    source: SRC.mv, verifie: false,
  },
  {
    id: 'mv.transfo', tier: 'mv', type: 'machine', titre: 'Transformateur de puissance',
    but: 'Mode par défaut : 4 A en entrée -> 16 A en sortie au tier inférieur.',
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.ameliorations', tier: 'mv', type: 'machine', titre: 'Passer les machines LV en MV',
    but: 'Four à arc, assembleur, réacteur chimique, bain chimique, découpeuse, extrudeuse, graveur laser, extracteur et solidificateur de fluides.',
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.pyrolyse', tier: 'mv', type: 'machine', titre: 'Four à pyrolyse (Pyrolyse Oven)',
    but: 'Benzène et produits du bois à partir des fermes d’arbres.',
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.oxygene', tier: 'mv', type: 'procede', titre: 'Oxygène',
    but: 'À automatiser en premier, d’après le wiki.',
    recette: ['Culture de betteraves sucrières (crop manager)', 'Électrolyseurs pour en tirer l’oxygène'],
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.inox', tier: 'mv', type: 'procede', titre: 'Acier inoxydable',
    but: 'Coque des machines HV.',
    recette: ['Chrome + manganèse + fer + nickel (ou poudre d’invar)', 'Mélangeur, puis EBF en kanthal'],
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.polyethylene', tier: 'mv', type: 'procede', titre: 'Polyéthylène automatisé',
    but: 'Plastique pour les circuits et les machines.',
    recette: [
      'Pétrole -> distillerie -> naphta soufré',
      'Réacteur chimique -> naphta',
      'Réacteur chimique -> naphta fortement vapocraqué',
      'Distillerie -> éthylène',
      'Éthylène + oxygène -> polyéthylène (réacteur chimique ; étape pas décrite sur la page, à vérifier dans NEI)',
    ],
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.carburant', tier: 'mv', type: 'procede', titre: 'Diesel et benzène',
    but: 'Énergie MV et chimie.',
    recette: ['Diesel avec le mélangeur MV', 'Benzène à partir de fermes d’arbres'],
    source: SRC.mv, verifie: true,
  },
  {
    id: 'mv.silicium', tier: 'mv', type: 'procede', titre: 'Silicium qualité solaire, transistors, circuits intégrés',
    but: 'Les circuits HV.',
    source: SRC.mv, verifie: true,
  },

  // ---------------- HV ----------------
  {
    id: 'hv.objectif', tier: 'hv', type: 'objectif', titre: 'Salle blanche et circuits EV',
    but: 'La salle blanche ouvre la tour de distillation et l’établi de la NASA ; les circuits EV permettent l’assembleur de circuits HV.',
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.salleblanche', tier: 'hv', type: 'machine', titre: 'Salle blanche (Cleanroom)',
    but: 'La plupart des circuits avancés doivent y être fabriqués.',
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.distillation', tier: 'hv', type: 'machine', titre: 'Tour de distillation',
    but: 'Raffinage complet du pétrole et des produits chimiques.',
    recette: ['Environ 56 lingots d’acier inoxydable par couche'],
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.congelateur', tier: 'hv', type: 'machine', titre: 'Congélateur sous vide (Vacuum Freezer)',
    but: 'Refroidir les lingots chauds (titane...).',
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.lcr', tier: 'hv', type: 'machine', titre: 'Grand réacteur chimique (Large Chemical Reactor)',
    but: 'Overclocks parfaits : beaucoup plus efficace que les réacteurs simples.',
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.autres', tier: 'hv', type: 'machine', titre: 'Craqueur de pétrole, Multi Smelter, compresseur à implosion',
    but: 'Craquage, cuisson en masse, et l’implosion pour la fusée.',
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.fusee', tier: 'hv', type: 'objectif', titre: 'Fusée de tier 1 (Lune)',
    but: 'Établi de la NASA et compresseur à implosion ; la Lune donne le minerai de titane.',
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.chlore', tier: 'hv', type: 'procede', titre: 'Chlore',
    but: 'Nécessaire au titane.',
    recette: ['Sel / sel gemme', 'Électrolyse'],
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.titane', tier: 'hv', type: 'procede', titre: 'Titane',
    but: 'Coque des machines EV.',
    recette: ['Rutile + carbone + chlore -> tétrachlorure de titane', 'EBF -> lingot de titane chaud', 'Congélateur sous vide -> lingot de titane'],
    source: SRC.hv, verifie: true,
  },
  {
    id: 'hv.chimie', tier: 'hv', type: 'procede', titre: 'Diesel au cétane, benzène, phénol, toluène',
    but: 'Meilleur carburant et chimie organique (tour de distillation et four à pyrolyse).',
    source: SRC.hv, verifie: true,
  },

  // ---------------- EV ----------------
  {
    id: 'ev.objectif', tier: 'ev', type: 'objectif', titre: 'Fusée de tier 2 (Mars)',
    but: 'Fin de l’EV selon le wiki ; elle demande des générateurs de champ EV (tungstène, HSS-G).',
    source: SRC.ev, verifie: true,
  },
  {
    id: 'ev.me', tier: 'ev', type: 'machine', titre: 'Réseau ME (Applied Energistics 2)',
    but: 'Stockage et autocraft centralisés.',
    source: SRC.ev, verifie: true,
  },
  {
    id: 'ev.minerais', tier: 'ev', type: 'machine', titre: 'Multiblocs de traitement des minerais',
    but: 'Centrifugeuse industrielle, broyeur industriel (Maceration Stack), laveur de minerai (Ore Washing Plant), grande raffinerie thermique.',
    source: SRC.ev, verifie: true,
  },
  {
    id: 'ev.energie', tier: 'ev', type: 'machine', titre: 'Énergie centralisée',
    but: 'Grand moteur à combustion, grande turbine à gaz, grand brûleur semi-fluide ; stockage dans un Lapotronic Supercapacitor (300 000 000 EU au minimum).',
    source: SRC.ev, verifie: true,
  },
  {
    id: 'ev.titane', tier: 'ev', type: 'procede', titre: 'Titane depuis l’ilménite',
    but: 'Titane en série.',
    recette: ['Bain chimique EV : ilménite + acide sulfurique -> rutile', 'Rutile + carbone + acide chlorhydrique -> tétrachlorure de titane', 'EBF avec du magnésium -> lingot de titane chaud'],
    source: SRC.ev, verifie: true,
  },
  {
    id: 'ev.platine', tier: 'ev', type: 'procede', titre: 'Début de la ligne du platine',
    but: 'Les métaux du groupe du platine ; le TPV-Alloy sert aux bobines de l’EBF.',
    recette: ['PMP (poudre de métaux du groupe du platine) + eau régale'],
    source: SRC.ev, verifie: true,
  },
  {
    id: 'ev.tungstene', tier: 'ev', type: 'procede', titre: 'Tungstène',
    but: 'Pour l’acier au tungstène (coque IV) et le HSS-G.',
    recette: [
      'Tungstate -> tungstate de sodium (autoclave EV)',
      '-> scheelite -> acide tungstique',
      '-> trioxyde de tungstène (EBF)',
    ],
    source: SRC.ev, verifie: true,
  },

  // ---------------- IV ----------------
  {
    id: 'iv.assemblyline', tier: 'iv', type: 'machine', titre: 'Chaîne d’assemblage (Assembly Line)',
    but: 'Machine clé de l’IV et des tiers suivants.',
    source: SRC.tier, verifie: true,
  },
  {
    id: 'iv.materiaux', tier: 'iv', type: 'procede', titre: 'Matériaux de l’IV',
    but: 'Naquadah, osmium, alliage stellaire, HSS-S, rhodium, palladium.',
    source: SRC.tier, verifie: true,
  },
];

export const SOURCES = Object.values(SRC);
