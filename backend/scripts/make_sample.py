"""Builds the sample PDF offered on the empty screen: python scripts/make_sample.py"""
from pathlib import Path

import pymupdf

OUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "how-paper-is-made.pdf"

PAGES = [
    """
    <h1>How paper is made</h1>
    <p class="lead">A short guide from fibre to finished sheet</p>
    <h2>What paper is</h2>
    <p>Paper is a thin mat of cellulose fibres. The fibres are suspended in water, drained on a
    screen, pressed and dried. As the water leaves, neighbouring fibres are drawn together and
    hydrogen bonds form between them. Those bonds, not glue, are what hold an ordinary sheet
    together, which is why paper falls apart when it is soaked.</p>
    <h2>Where it began</h2>
    <p>Papermaking is traditionally credited to Cai Lun, an official of the Han court in China, who
    described a process using bark, hemp, rags and fishing nets in 105 CE. Older fragments have been
    found by archaeologists, so he probably improved an existing craft rather than inventing it.</p>
    <p>The craft moved west along trade routes and reached Europe through Islamic Spain. European
    mills made paper mostly from linen and cotton rags until the nineteenth century, when a shortage
    of rags pushed them towards wood.</p>
    """,
    """
    <h2>Turning wood into pulp</h2>
    <p>Wood is roughly half cellulose. Most of the rest is hemicellulose and lignin, the stiff
    material that binds the fibres in a living tree. Pulping separates the fibres, and there are two
    main ways to do it.</p>
    <p>Mechanical pulping grinds the wood. It keeps most of the tree, with yields above 90 percent,
    but the lignin stays in the sheet. Newsprint is made this way.</p>
    <p>Chemical pulping, chiefly the kraft process, cooks wood chips in sodium hydroxide and sodium
    sulfide to dissolve the lignin. The yield is only about 45 to 55 percent, but the fibres stay
    long and the paper is much stronger. The dissolved lignin is burned to power the mill.</p>
    <h2>Forming the sheet</h2>
    <p>The pulp is diluted until it is more than 99 percent water and sprayed onto a fast-moving mesh.
    Water drains through the mesh, rollers press out more, and steam-heated cylinders dry what is
    left. A finished sheet still holds around 5 percent moisture.</p>
    """,
    """
    <h2>Why old paper turns yellow</h2>
    <p>Lignin darkens when it is exposed to light and oxygen. A newspaper left on a windowsill can
    yellow within days because mechanical pulp keeps its lignin. Paper made from chemical pulp has
    far less and stays white for much longer.</p>
    <p>Acid is the other enemy. From the middle of the nineteenth century many mills sized paper with
    alum and rosin, which leaves the sheet acidic. The acid slowly cuts the cellulose chains and the
    page becomes brittle. Permanent papers avoid this with an alkaline filler, usually calcium
    carbonate.</p>
    <h2>Recycling</h2>
    <p>Used paper is mixed with water to break it back into pulp, then screened and washed to remove
    ink and staples. Each pass shortens the fibres. They can usually be recycled five to seven times
    before they are too short to bond, so mills blend in some fresh fibre.</p>
    """,
]

CSS = """
body { font-family: serif; font-size: 12.5pt; line-height: 1.5; color: #1c1c1c; }
h1 { font-size: 30pt; line-height: 1.1; margin: 0 0 4pt 0; }
h2 { font-size: 16pt; margin: 20pt 0 4pt 0; }
p { margin: 0 0 9pt 0; }
.lead { font-size: 14pt; color: #555; margin-bottom: 14pt; }
"""

doc = pymupdf.open()
for number, html in enumerate(PAGES, start=1):
    page = doc.new_page(width=540, height=720)
    page.insert_htmlbox(pymupdf.Rect(64, 64, 476, 650), html, css=CSS)
    page.insert_text((266, 688), str(number), fontname="tiro", fontsize=10, color=(0.4, 0.4, 0.4))
doc.set_metadata({"title": "How paper is made"})
doc.subset_fonts()
doc.save(OUT, garbage=4, deflate=True)
print(OUT, OUT.stat().st_size)
