<p align="center"><img src="build-resources/icon.png" width="96" height="96" alt="הסמל של Vaultkin"></p>

<h1 align="center">Vaultkin</h1>

<p align="center" dir="rtl"><b>הסיסמאות והקודים הדו־שלביים שלכם, נעולים במכשיר שלכם.</b></p>

<p align="center">
  <a href="https://github.com/solvaris-studio/vaultkin/releases"><img src="https://img.shields.io/badge/Download-Windows_|_macOS_|_Linux-6366F1?style=for-the-badge" alt="הורדה ל־Windows, ל־macOS ול־Linux"></a>
  <a href="https://solvaris-studio.github.io/vaultkin/"><img src="https://img.shields.io/badge/Website-vaultkin-444444?style=for-the-badge" alt="האתר"></a>
</p>

<p align="center"><a href="README.md">English</a> · <b>עברית</b></p>

<p align="center"><img src="docs/images/demo.webp" width="800" alt="העתקת סיסמה ב־Vaultkin; הלוח מתנקה לבד"></p>

<div dir="rtl">

Vaultkin הוא מנהל סיסמאות ומחולל קודים דו־שלביים, חינמי ובקוד פתוח. אין הרשמה ואין שרת שלנו: הכספת מוצפנת במכשיר שלכם, ורק הסיסמה הראשית פותחת אותה. אנחנו לא יכולים לפתוח אותה, וגם לא לאפס את הסיסמה.

> **גרסת בטא פתוחה.** שמרו גיבוי של הכספת. לתוכנות עוד אין חתימה דיגיטלית, ולכן Windows ו־macOS מזהירים בהפעלה הראשונה; ראו את [מדיניות החתימה](docs/CODE_SIGNING_POLICY.md).

## מה הוא עושה

- **שומר סיסמאות וקודים דו־שלביים ביחד**, עם פתקים מאובטחים ותבניות מוכנות לכרטיסים, מפתחות SSH, ‏Wi-Fi, דרכונים, רישיונות ועוד.
- **מגדל השמירה** מוצא סיסמאות חלשות, ישנות וחוזרות, ונותן לכספת ציון מ־0 עד 100.
- **בודק אם סיסמה דלפה** מול Have I Been Pwned. רק חמשת התווים הראשונים של הגיבוב יוצאים מהמכשיר, אף פעם לא הסיסמה.
- **מנקה אחריכם:** סיסמה שהועתקה נעלמת מהלוח אחרי 30 שניות, והכספת ננעלת לבד אחרי חמש דקות בלי שימוש. אפשר לשנות את שני הזמנים.
- **קל לעבור אליו:** ייבוא מ־Bitwarden, ‏1Password, ‏LastPass, ‏KeePass וקובצי CSV.
- **מסתנכרן רק אם רוצים**, דרך שרת WebDAV שלכם, בהצפנה מקצה לקצה, ומראה את שתי הגרסאות זו לצד זו כשיש הבדל ביניהן.
- **גיבוי על נייר:** הכספת המוצפנת כסדרה של קודי QR.
- **סיסמת חירום:** סיסמה שנייה שמוחקת את הכספת המקומית ומציגה כספת ריקה.
- **עברית ואנגלית**, עם תצוגה מלאה מימין לשמאל.

</div>

<p align="center">
  <img src="docs/images/vault.webp" width="49%" alt="הכספת, עם רשומות הדגמה">
  <img src="docs/images/authenticator.webp" width="49%" alt="קודים דו־שלביים">
</p>
<p align="center">
  <img src="docs/images/generator.webp" width="49%" alt="מחולל הסיסמאות">
  <img src="docs/images/watchtower.webp" width="49%" alt="מגדל השמירה: ציון האבטחה של הכספת">
</p>

<div dir="rtl">

תוסף לדפדפן שממלא סיסמאות באתרים נמצא בפיתוח, ועוד לא כלול בגרסאות.

## עוד מידע

- [המדריך למשתמש](docs/USER_GUIDE.he.md) ו[פתרון בעיות](docs/TROUBLESHOOTING.he.md)
- [פרטיות](docs/PRIVACY.md) (באנגלית): בלי חשבונות ובלי מדידה, עם רשימה של כל פנייה לרשת שהאפליקציה עושה
- [הערות אבטחה](docs/README.security.md), [מודל האיומים](docs/THREAT_MODEL.md) ו[איך מדווחים על בעיה](docs/SECURITY.md) (באנגלית)
- [יומן השינויים](CHANGELOG.md) ו[מפת הדרכים](docs/ROADMAP.md) (באנגלית)

## איך ההצפנה בנויה

המפתח נוצר מהסיסמה הראשית ב־Argon2id ‏(64MiB, ‏t=3, ‏p=1), הכספת מוצפנת ב־AES-256-GCM, ו־HMAC-SHA256 מגלה כל שינוי בה. הטבלה המלאה, עם התקנים, נמצאת ב[דף באנגלית](README.md#security-design).

## לבנות מהקוד

</div>

```bash
pnpm install
pnpm dev              # http://localhost:5173
pnpm electron:dev
```

<div dir="rtl">

Vaultkin נבנה בעזרת AI ונסקר בידי המפתח.

## רישיון

GPL-3.0-only. ראו את [LICENSE](LICENSE).

</div>

<!-- solvaris-links:start -->

---

<p align="center" dir="rtl">
  <b>נוצר על ידי Solvaris</b><br>
  <a href="https://solvaris-website.pages.dev/he/projects/vaultkin/">דף הפרויקט</a> · <a href="https://solvaris-website.pages.dev/he/">עוד אפליקציות, משחקים ותוספים</a>
</p>

<p align="center">
  <a href="https://www.youtube.com/@solvaris-studio"><img src="https://img.shields.io/badge/YouTube-FF0000?logo=youtube&amp;logoColor=white" alt="YouTube"></a>
  <a href="https://www.instagram.com/sol.varis/"><img src="https://img.shields.io/badge/Instagram-E4405F?logo=instagram&amp;logoColor=white" alt="Instagram"></a>
  <a href="https://www.tiktok.com/@solvaris1"><img src="https://img.shields.io/badge/TikTok-000000?logo=tiktok&amp;logoColor=white" alt="TikTok"></a>
</p>

<p align="center" dir="rtl">
  הפרויקט חינמי. אם הוא עוזר לכם, אפשר לתמוך בפיתוח שלו:
</p>

<p align="center">
  <a href="https://ko-fi.com/solvaris1"><img src="https://img.shields.io/badge/Ko--fi-FF5E5B?logo=kofi&amp;logoColor=white" alt="Ko-fi"></a>
  <a href="https://buymeacoffee.com/solvaris"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&amp;logoColor=black" alt="Buy Me a Coffee"></a>
  <a href="https://www.patreon.com/c/Solvaris"><img src="https://img.shields.io/badge/Patreon-FF424D?logo=patreon&amp;logoColor=white" alt="Patreon"></a>
</p>

<!-- solvaris-links:end -->
