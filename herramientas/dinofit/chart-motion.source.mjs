import {arc} from 'd3-shape';
import {animate} from 'animejs/animation';
import {createDrawable} from 'animejs/svg';
globalThis.DinoChartMotion=Object.freeze({
 arc:(options)=>arc().cornerRadius(options.corner??0)(options),
 glow:node=>animate(node,{opacity:[0,.95,.45],duration:760,ease:'out(3)'}),
 sweep:node=>animate(createDrawable(node),{draw:['0 0','0 1'],duration:510,ease:'out(3)'})
});
