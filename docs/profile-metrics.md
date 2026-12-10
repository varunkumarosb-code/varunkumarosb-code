# Profile metrics सेटअप

Private contributions को profile card में दिखाने और profile metrics workflow को दोबारा चलाने के लिए ये कदम अपनाएँ:

1. अपने GitHub profile पर जाएँ: <https://github.com/varunkumarosb-code>।
2. Contribution calendar के ऊपर **Contribution settings ▾** खोलें।
3. **Private contributions** या **Turn on private contributions** विकल्प को tick करें। इससे profile पर केवल private contributions का aggregate count दिखता है—private repository के नाम या individual activity सार्वजनिक नहीं होते।
4. इस repository के **Actions** tab पर जाएँ।
5. **Update profile README** workflow चुनें, **Run workflow** दबाएँ और `main` branch चुनकर पुष्टि करें।
6. Workflow पूरा होने पर README और `assets/streak.svg`, `assets/stats.svg`, `assets/languages.svg` अपडेट हो जाने चाहिए।

## अगर card पर अभी भी placeholder दिखे

- Workflow run खोलकर log में `GitHub GraphQL HTTP status` और किसी GraphQL error को देखें।
- Repository Settings → Secrets and variables → Actions में `METRICS_TOKEN` secret मौजूद होना चाहिए। Token को account की private contribution data पढ़ने की अनुमति होनी चाहिए। Workflow `METRICS_TOKEN` न मिलने पर `GITHUB_TOKEN` इस्तेमाल करता है, जिसकी private repository access सीमित हो सकती है।
- Token को README, issue, या chat में कभी paste न करें। आवश्यक permission होने के बाद workflow को फिर से **Run workflow** करें।
