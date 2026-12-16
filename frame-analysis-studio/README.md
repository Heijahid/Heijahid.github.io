# FrameLab · 2D Frame Analysis Studio

A browser-based plane-frame modeler and first-order linear analysis tool. Edit joint coordinates, nodal loads and restraints; define member properties and global uniform loads; analyze the structure and inspect reactions, joint displacements and local member end actions. Models can be imported and exported as JSON.

## Units

- Joint coordinates: m
- Nodal forces: kN; nodal moments: kN·m
- Member modulus: GPa; area: cm²; second moment of area: cm⁴
- Uniform member load components: global kN/m
- Results: translations in mm, rotations in mrad, forces in kN and moments in kN·m

## Method and limitations

The solver uses the direct stiffness method, three degrees of freedom per joint, Euler–Bernoulli prismatic frame elements, and consistent nodal loads for uniform global member loads. It assumes small displacements, linear-elastic material behavior, rigid joints and first-order analysis. It does not model releases, support settlements, shear deformation, buckling, second-order effects, self-weight, or member/connection design checks. Verify inputs and results independently; this tool is not a substitute for professional engineering review.

No build step, external service, or third-party dependency is required.
