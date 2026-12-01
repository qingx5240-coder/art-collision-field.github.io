const duration = 820;
const frameSteps = 18;
const ink = ['#ad9ba344', '#b09aa65d', '#cbb4bd7a'];

function grain(column, row) {
  const hash = Math.imul(column + 1, 374761393) ^ Math.imul(row + 1, 668265263);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

export function createEntryTransition(canvas, reducedMotion) {
  const context = canvas.getContext('2d');
  let playing = false;

  return function play(changePage, onComplete) {
    if (playing) return;
    if (!context || reducedMotion.matches) {
      changePage();
      onComplete();
      return;
    }

    const { width, height } = canvas.parentElement.getBoundingClientRect();
    if (!width || !height) {
      changePage();
      onComplete();
      return;
    }

    playing = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(width * dpr);
    canvas.height = Math.ceil(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const tile = Math.round(Math.max(8, Math.min(16, width / 85)));
    const columns = Math.ceil(width / tile);
    const rows = Math.ceil(height / tile);
    const cells = [];
    const paper = context.createLinearGradient(width, height * 0.25, 0, height);
    paper.addColorStop(0, '#ecd3db');
    paper.addColorStop(0.53, '#eee1e0');
    paper.addColorStop(1, '#ede6dc');

    for (let row = 0; row < rows; row++) {
      const y = (row + 0.5) / rows;
      const edgeDistance = Math.min(y, 1 - y) * 2;
      const phase = y < 0.5 ? 0 : 1.8;
      for (let column = 0; column < columns; column++) {
        const x = column / columns;
        const wave = Math.sin(x * 15 + phase) * 0.063
          + Math.sin(x * 31 + phase) * 0.035;
        const delay = Math.max(0, 0.027 + edgeDistance * 0.66 + wave + grain(column, row) * 0.12);
        cells.push({
          x: column * tile,
          y: row * tile,
          delay,
          tone: Math.floor(grain(column + 23, row + 11) * ink.length)
        });
      }
    }

    function paint(coverage) {
      context.clearRect(0, 0, width, height);
      context.fillStyle = paper;
      if (coverage === 1) {
        context.fillRect(0, 0, width, height);
        return;
      }
      const covered = new Path2D();
      const edge = ink.map(() => new Path2D());
      for (const cell of cells) {
        const depth = coverage - cell.delay;
        if (depth > 0.125) covered.rect(cell.x, cell.y, tile + 0.25, tile + 0.25);
        else if (depth > 0) edge[cell.tone].rect(cell.x + 1, cell.y + 1, tile - 2, tile - 2);
      }
      context.fill(covered);
      edge.forEach((path, index) => {
        context.fillStyle = ink[index];
        context.fill(path);
      });
    }

    canvas.hidden = false;
    let start;
    let changed = false;
    let lastCoverage = -1;

    function frame(now) {
      start ??= now;
      const progress = Math.min(1, (now - start) / duration);
      if (!changed && progress >= 0.5) {
        paint(1);
        changePage();
        changed = true;
        lastCoverage = 1;
      } else {
        const sweep = 1 - Math.abs(progress * 2 - 1);
        const coverage = Math.round(sweep * frameSteps) / frameSteps;
        if (coverage !== lastCoverage) {
          paint(coverage);
          lastCoverage = coverage;
        }
      }
      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        canvas.hidden = true;
        playing = false;
        onComplete();
      }
    }

    requestAnimationFrame(frame);
  };
}
