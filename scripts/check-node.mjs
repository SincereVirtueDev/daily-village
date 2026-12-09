const [major,minor]=process.versions.node.split('.').map(Number);
if(major<24||(major===24&&minor<18)){
  console.error(`Daily Village needs Node 24.18.0+; found ${process.versions.node}. Run nvm install && nvm use in the project directory.`);
  process.exitCode=1;
}
