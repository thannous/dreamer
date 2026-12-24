// Relief et matière vivante des tableaux de symboles. window.SymbolRelief.mount(cadre, réglages) pose le relief sur une
// peinture ; sur une fiche du site, la configuration de la page suffit (page.js).
import { mount } from './mount.js';
import { boot } from './page.js';

window.SymbolRelief = { mount, page: null };
boot(window.SymbolRelief);
