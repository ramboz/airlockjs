// The Target XT content block: a stable DOM the activity's dom-actions address by selector.
export default function decorate(block) {
  const title = document.createElement('h2');
  title.className = 'offer-title';
  title.textContent = 'Control offer';
  const text = document.createElement('p');
  text.className = 'offer-text';
  text.textContent = 'Standard pricing applies.';
  const cta = document.createElement('a');
  cta.className = 'offer-cta';
  cta.href = '/pricing';
  cta.textContent = 'See pricing';
  const img = document.createElement('img');
  img.className = 'offer-img';
  img.src = '/media/control.svg';
  img.width = 120;
  img.height = 60;
  img.alt = 'Offer';
  block.replaceChildren(title, text, cta, img);
}
