// @stripe/stripe-react-native declares compileOnly
// com.stripe:stripe-android-issuing-push-provisioning, which pulls
// com.google.android.gms:play-services-tapandpay. Google does not publish
// that artifact on any public Maven repo, so Gradle fails to resolve it.
// The Stripe module calls push provisioning by reflection, so dropping the
// transitive dependency only disables Issuing "Add to Google Wallet"
// (not used by StageBuddy). R8 then reports the compileOnly push
// provisioning classes as missing, so they get a -dontwarn rule too.
const fs = require("fs");
const path = require("path");
const { withDangerousMod, withProjectBuildGradle } = require("expo/config-plugins");

const MARKER = "// with-no-tapandpay";
const SNIPPET = `
${MARKER}
allprojects {
  configurations.all {
    exclude group: "com.google.android.gms", module: "play-services-tapandpay"
  }
}
`;
const PROGUARD_RULE = "-dontwarn com.stripe.android.pushProvisioning.**";

module.exports = function withNoTapAndPay(config) {
  config = withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += SNIPPET;
    }
    return cfg;
  });
  return withDangerousMod(config, [
    "android",
    (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
      if (!current.includes(PROGUARD_RULE)) {
        fs.writeFileSync(file, `${current}\n# with-no-tapandpay\n${PROGUARD_RULE}\n`);
      }
      return cfg;
    },
  ]);
};
