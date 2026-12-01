const movementText = [
  ['France', 'Fauvism uses liberated, non-natural color and direct brushwork to give simplified forms an emotional charge.', ['Liberated color', 'Non-natural hues', 'Direct brushwork', 'Simplified forms']],
  ['France', 'Cubism breaks objects into shifting viewpoints and rebuilds them as intersecting planes.', ['Multiple viewpoints', 'Faceted form', 'Fragmented space', 'Muted structure']],
  ['France', 'Surrealism joins familiar images in unfamiliar ways, giving dreams and improbable spaces visual form.', ['Dream logic', 'Unexpected pairings', 'Altered scale', 'Fluid space']],
  ['Switzerland and Germany', 'Dada uses collage, found images, and chance to interrupt conventional visual order.', ['Collage', 'Found imagery', 'Chance', 'Visual rupture']],
  ['Italy', 'Futurism repeats contours and tilts forms to make speed and movement visible.', ['Speed', 'Repeated motion', 'Diagonal force', 'Mechanical rhythm']],
  ['Germany', 'Expressionism bends form and intensifies color to convey a subjective emotional response.', ['Emotive color', 'Distorted form', 'Strong line', 'Subjective space']],
  ['United States', 'Abstract Expressionism makes gesture, scale, and fields of color visible as traces of the painting process.', ['Action painting', 'Color fields', 'Large scale', 'Spontaneous marks']],
  ['France', 'Impressionism captures changing light through loose, short strokes and open color relationships.', ['Changing light', 'Short strokes', 'Open-air study', 'Atmosphere']],
  ['France', 'Pointillism builds luminous images from small adjacent marks whose colors blend in the viewer’s eye.', ['Adjacent dots', 'Optical mixing', 'Measured rhythm', 'Luminous color']],
  ['Russia', 'Constructivism organizes geometry, materials, and directional contrast into a clear visual structure.', ['Geometric structure', 'Diagonal force', 'Strong contrast', 'Constructed order']],
  ['Russia', 'Suprematism explores pure visual sensation through elementary shapes suspended in open space.', ['Basic geometry', 'Non-objective form', 'Open space', 'Flat planes']],
  ['The Netherlands', 'De Stijl reduces composition to horizontal and vertical lines, primary colors, and balanced space.', ['Orthogonal grid', 'Primary colors', 'White space', 'Balance']],
  ['Germany', 'Bauhaus connects elementary shapes and colors with purposeful, experimental design.', ['Basic shapes', 'Functional order', 'Primary colors', 'Design study']],
  ['Japan', 'Metabolism imagines architecture as an expandable system of replaceable modules and growing structures.', ['Modular units', 'Growth', 'Structural systems', 'Replaceable parts']],
  ['Europe', 'Art Nouveau lets flowing lines and plant-derived shapes connect image, object, and ornament.', ['Organic curves', 'Decorative line', 'Integrated design', 'Flowing contour']],
  ['France and beyond', 'Art Deco combines symmetry, stepped geometry, and refined surfaces into a precise decorative language.', ['Geometric ornament', 'Symmetry', 'Metallic accents', 'Radiating form']],
  ['France and Europe', 'Neoclassicism favors clear outlines, measured composition, and restrained color.', ['Clear contour', 'Classical order', 'Stable composition', 'Restrained color']],
  ['Italy and Europe', 'Baroque compositions use dramatic light, forceful movement, and layered space to direct the eye.', ['Dramatic light', 'Dynamic form', 'Layered space', 'Rich detail']],
  ['France', 'Rococo uses pastel color, asymmetrical curves, and delicate ornament to keep space light and fluid.', ['Pastels', 'Light curves', 'Fine ornament', 'Airy space']],
  ['United Kingdom and United States', 'Pop Art repeats familiar printed images and sharp color blocks as a graphic visual language.', ['Printed imagery', 'Repetition', 'Bold color', 'Graphic edges']],
  ['Europe and United States', 'Op Art arranges high-contrast lines and grids to create optical movement on a flat surface.', ['Optical illusion', 'High contrast', 'Repeated lines', 'Visual vibration']],
  ['United States', 'Minimalism removes excess detail so simple forms, intervals, and material relationships become visible.', ['Reduced elements', 'Basic forms', 'Repetition', 'Restrained color']],
  ['International visual culture', 'Maximalism layers dense pattern, ornament, and color to create a deliberately abundant surface.', ['Dense layering', 'Pattern', 'Ornament', 'Color mixing']],
  ['Europe and North America', 'Postmodernism mixes references, frames, and styles instead of insisting on one pure visual system.', ['Quotation', 'Mixed styles', 'Layered context', 'Visual contrast']],
  ['Japan', 'Ukiyo-e uses crisp woodblock lines, flat color, and carefully placed open space.', ['Woodblock line', 'Flat color', 'Open space', 'Rhythmic layout']],
  ['China and East Asia', 'Ink Art explores the weight of a brushstroke, tonal depth, diffusion, and purposeful empty space.', ['Ink gradation', 'Brush rhythm', 'Open space', 'Diffusion']],
  ['Japan', 'Superflat emphasizes even color, clean contour, and the compressed depth of a printed surface.', ['Flat imagery', 'Even color', 'Clean contour', 'Repeated motifs']],
  ['Italy', 'Memphis combines lively geometric shapes and clashing decorative patterns in playful compositions.', ['Geometric pattern', 'Bright blocks', 'Contrast', 'Playful assembly']],
  ['Contemporary visual design', 'Neo Brutalism uses blunt edges, exposed structure, and direct graphic contrast.', ['Rough planes', 'Direct type', 'Hard edges', 'Exposed form']],
  ['Poster and digital design', 'New Grunge layers worn surfaces, broken type, and shifted registration into a distressed image.', ['Worn texture', 'Broken type', 'Layering', 'Misalignment']],
  ['Digital art and painting', 'Modern Surrealism combines realistic surfaces with impossible scale and quietly strange arrangements.', ['Digital collage', 'Altered scale', 'Realistic texture', 'Unexpected form']],
  ['Global digital visual culture', 'Y2K Visual Culture brought translucent color, glossy surfaces, and rounded futuristic forms into everyday technology and media.', ['Translucent color', 'Glossy surfaces', 'Rounded forms', 'Digital optimism']]
];

const ruleText = {
  cover: ['Color overlay', (a, b) => `${b} lays a new color field over part of ${a}'s surface.`],
  blocks: ['Adjacent color blocks', (a, b) => `${b}'s modular blocks sit beside ${a}'s existing color rather than averaging into it.`],
  shards: ['Fragment insertion', (a, b) => `${b}'s angular fragments interrupt the outline of ${a}.`],
  seep: ['Color seep', (a, b) => `${b}'s color enters the edges and soft transitions of ${a}.`],
  repeat: ['Pattern repetition', (a, b) => `${b}'s motif repeats across selected areas of ${a}.`],
  invert: ['Local inversion', (a, b) => `${b} reverses part of ${a}'s light and dark relationship.`],
  dominant: ['Color dominance', (a, b) => `${b}'s strongest color becomes the leading accent on ${a}.`],
  grid: ['Grid imprint', (a, b) => `${b}'s structural grid is pressed over part of ${a}.`]
};

export function movementCopy(movement) {
  const [origin, description, features] = movementText[movement.number - 1];
  return {origin, description, features};
}

export function collisionCopy(result, subject, source) {
  const [rule, describe] = ruleText[result.rule] || ruleText.blocks;
  return {rule, effect: describe(subject.englishName, source.englishName)};
}
