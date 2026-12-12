// The bare template ships org.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m.
// With this many native modules R8 (minifyReleaseWithR8) thrashes on that heap
// and the CI release build hit its 60 min timeout (run 49011435516).
const { withGradleProperties } = require("expo/config-plugins");

const JVM_ARGS = "-Xmx4g -XX:MaxMetaspaceSize=1g";

module.exports = function withGradleHeap(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === "property" && item.key === "org.gradle.jvmargs"),
    );
    cfg.modResults.push({ type: "property", key: "org.gradle.jvmargs", value: JVM_ARGS });
    return cfg;
  });
};
