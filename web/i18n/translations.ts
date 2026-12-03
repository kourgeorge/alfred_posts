// English message keys map to Hebrew and Arabic, in that order.
export const translations: Record<string, [string, string]> = {
  "Credentials travel over a secure connection and are saved on your own server.": ["פרטי הגישה עוברים בחיבור מאובטח ונשמרים בשרת שלכם.", "تنتقل بيانات الاعتماد عبر اتصال آمن وتُحفظ على خادمك."],
  "They’re never saved in this website. Press Show to see a saved key. To change a key, simply enter a replacement.": ["הן לא נשמרות באתר הזה. לחצו על הצגה כדי לראות מפתח שמור. כדי לשנות מפתח, הזינו מפתח חדש.", "لا تُحفظ في هذا الموقع. اضغط إظهار لرؤية مفتاح محفوظ. لتغيير مفتاح، أدخل بديلاً."],
  "Show reveals the saved key or token.": ["הצגה חושפת את המפתח או האסימון השמור.", "يكشف زر الإظهار المفتاح أو الرمز المحفوظ."],
  "Show {label}": ["הצגת {label}", "إظهار {label}"],
  "Hide {label}": ["הסתרת {label}", "إخفاء {label}"],
  "Paste a replacement to change a key. Press Show to see the saved key.": ["הדביקו מפתח חדש כדי לשנות. לחצו על הצגה כדי לראות את המפתח השמור.", "الصق بديلاً لتغيير المفتاح. اضغط إظهار لرؤية المفتاح المحفوظ."],
  "Keys are saved as plain text on your own server. Press Show to see one.": ["המפתחות נשמרים כטקסט רגיל בשרת שלכם. לחצו על הצגה כדי לראות אחד.", "تُحفظ المفاتيح كنص عادي على خادمك. اضغط إظهار لرؤية أحدها."],
  "Credentials travel over a secure connection and are saved encrypted on your own server.": ["פרטי הגישה עוברים בחיבור מאובטח ונשמרים מוצפנים בשרת שלכם.", "تنتقل بيانات الاعتماد عبر اتصال آمن وتُحفظ مشفّرة على خادمك الخاص."],
  "Your own server": ["השרת שלכם", "خادمك الخاص"],
  "A new token is checked with Telegram and connected automatically.": ["טוקן חדש נבדק מול טלגרם ומתחבר אוטומטית.", "يُفحص الرمز الجديد لدى تيليغرام ويتصل تلقائيًا."],
  "The check uses your saved schedules when it starts. Paused, future, and expired recurring tasks are not forced to run.": ["הבדיקה משתמשת בלוחות הזמנים השמורים שלכם כשהיא מתחילה. משימות מושהות, עתידיות או שפג תוקפן לא מופעלות בכוח.", "يستخدم الفحص جداولك المحفوظة عند بدئه. لا تُشغَّل المهام المتوقفة أو المستقبلية أو المنتهية قسرًا."],
  "API base URL (optional)": ["כתובת בסיס ל־API (אופציונלי)", "عنوان API الأساسي (اختياري)"],
  "For LiteLLM or another OpenAI-compatible server. Leave empty to use OpenAI. To go back to OpenAI, enter https://api.openai.com/v1.": ["לשימוש ב־LiteLLM או בשרת אחר התואם ל־OpenAI. השאירו ריק כדי להשתמש ב־OpenAI. כדי לחזור ל־OpenAI, הזינו https://api.openai.com/v1.", "لاستخدام LiteLLM أو خادم آخر متوافق مع OpenAI. اتركه فارغًا لاستخدام OpenAI. للعودة إلى OpenAI أدخل https://api.openai.com/v1."],
  "more": ["עוד", "المزيد"],
  "Instagram captions can have up to 2,200 characters.": ["כיתוב באינסטגרם יכול להכיל עד 2,200 תווים.", "يمكن أن يصل طول وصف إنستغرام إلى 2,200 حرف."],
  "Test": ["בדיקה", "اختبار"],
  "Test OpenAI server": ["בדיקת שרת OpenAI", "اختبار خادم OpenAI"],
  "Testing the OpenAI server…": ["בודק את שרת ה־OpenAI…", "جارٍ اختبار خادم OpenAI…"],
  "OpenAI test finished": ["בדיקת OpenAI הסתיימה", "انتهى اختبار OpenAI"],
  "OK. {count} models available.": ["תקין. {count} מודלים זמינים.", "سليم. {count} نماذج متاحة."],
  "Save an API key first, then test.": ["שמרו קודם מפתח API ואז בדקו.", "احفظ مفتاح API أولًا ثم اختبر."],
  "The API base URL is not valid. Use an https:// address (http:// only for localhost).": ["כתובת הבסיס ל־API אינה תקינה. השתמשו בכתובת https:// (http:// רק עבור localhost).", "عنوان API الأساسي غير صالح. استخدم عنوان https:// (‏http:// فقط لـ localhost)."],
  "The server rejected the key ({status}). Check the API key.": ["השרת דחה את המפתח ({status}). בדקו את מפתח ה־API.", "رفض الخادم المفتاح ({status}). تحقق من مفتاح API."],
  "Could not reach the server. Check the API base URL.": ["לא ניתן להגיע לשרת. בדקו את כתובת הבסיס ל־API.", "تعذر الوصول إلى الخادم. تحقق من عنوان API الأساسي."],
  "The server answered with an error ({status}).": ["השרת החזיר שגיאה ({status}).", "أعاد الخادم خطأ ({status})."],
  "The server did not return a model list. Check that the address ends where /models is served.": ["השרת לא החזיר רשימת מודלים. בדקו שהכתובת מסתיימת במקום שבו /models זמין.", "لم يُرجع الخادم قائمة نماذج. تحقق من أن العنوان ينتهي حيث يتوفر /models."],
  "Save the key and address first; the test uses the saved values.": ["שמרו קודם את המפתח והכתובת; הבדיקה משתמשת בערכים השמורים.", "احفظ المفتاح والعنوان أولًا؛ يستخدم الاختبار القيم المحفوظة."],
  "Post types": ["סוגי פוסטים", "أنواع المنشورات"],
  "Add a post type": ["הוספת סוג פוסט", "إضافة نوع منشور"],
  "Add post type": ["הוספת סוג הפוסט", "إضافة نوع المنشور"],
  "Each post type has its own prompt and source.": ["לכל סוג פוסט יש הנחיות ומקור משלו.", "لكل نوع منشور تعليمات ومصدر خاصان به."],
  "No post types yet. Add one to write its caption instructions.": ["עדיין אין סוגי פוסטים. הוסיפו אחד כדי לכתוב לו הנחיות.", "لا توجد أنواع منشورات بعد. أضف نوعًا لتكتب تعليماته."],
  "Prompt for {name}": ["הנחיות עבור {name}", "تعليمات {name}"],
  "Post type name": ["שם סוג הפוסט", "اسم نوع المنشور"],
  "Format": ["פורמט", "الصيغة"],
  "Format: {format}.": ["פורמט: {format}.", "الصيغة: {format}."],
  "News": ["חדשות", "الأخبار"],
  "News posts search the web, so they have no Drive source.": ["פוסטים של חדשות מחפשים ברשת, ולכן אין להם מקור ב־Google Drive.", "منشورات الأخبار تبحث في الإنترنت، لذلك ليس لها مصدر في Google Drive."],
  "New posts of this type are picked from this Google Drive folder. Add folders in Settings → Connections.": ["פוסטים חדשים מהסוג הזה נבחרים מתיקיית ה־Google Drive הזאת. מוסיפים תיקיות בהגדרות ← חיבורים.", "تُختار المنشورات الجديدة من هذا النوع من مجلد Google Drive هذا. أضف المجلدات في الإعدادات ← الاتصالات."],
  "Save each post type separately. Restoring a default takes effect after you save it.": ["שמרו כל סוג פוסט בנפרד. שחזור ברירת המחדל נכנס לתוקף אחרי השמירה.", "احفظ كل نوع منشور على حدة. تسري استعادة الافتراضي بعد الحفظ."],
  "A kind of post with its own prompt and source, for example Arabic videos or Simulator posts.": ["סוג פוסט עם הנחיות ומקור משלו, למשל סרטונים בערבית או פוסטים על הסימולטור.", "نوع منشور له تعليمات ومصدر خاصان به، مثل فيديوهات بالعربية أو منشورات المحاكي."],
  "e.g. Simulator posts": ["למשל: פוסטים על הסימולטור", "مثلًا: منشورات المحاكي"],
  "It starts with the built-in prompt for this format and the first source of its kind. You can change both after you add it.": ["הוא מתחיל עם הנחיות ברירת המחדל של הפורמט ועם המקור הראשון מהסוג שלו. אפשר לשנות את שניהם אחרי ההוספה.", "يبدأ بالتعليمات الافتراضية لهذه الصيغة وبأول مصدر من نوعه. يمكنك تغيير الاثنين بعد الإضافة."],
  "Adding your post type…": ["מוסיף את סוג הפוסט…", "جارٍ إضافة نوع المنشور…"],
  "Post type added. Write its prompt and choose its source.": ["סוג הפוסט נוסף. כתבו לו הנחיות ובחרו מקור.", "تمت إضافة نوع المنشور. اكتب تعليماته واختر مصدره."],
  "Save post type": ["שמירת סוג פוסט", "حفظ نوع المنشور"],
  "Delete post type": ["מחיקת סוג הפוסט", "حذف نوع المنشور"],
  "Delete this post type?": ["למחוק את סוג הפוסט הזה?", "حذف نوع المنشور هذا؟"],
  "“{name}” and its prompt will be removed. Posts you already made are not changed.": ["„{name}” וההנחיות שלו יימחקו. פוסטים שכבר נוצרו לא משתנים.", "سيُحذف «{name}» وتعليماته. لا تتغير المنشورات التي أنشأتها من قبل."],
  "Keep post type": ["השארת סוג הפוסט", "الإبقاء على نوع المنشور"],
  "Deleting your post type…": ["מוחק את סוג הפוסט…", "جارٍ حذف نوع المنشور…"],
  "Post type deleted": ["סוג הפוסט נמחק", "تم حذف نوع المنشور"],
  "This post type is still in use": ["סוג הפוסט הזה עדיין בשימוש", "نوع المنشور هذا ما زال مستخدمًا"],
  "This post type is used by: {names}. Change or delete those schedules first.": ["סוג הפוסט הזה משמש את: {names}. שנו או מחקו קודם את התזמונים האלה.", "يستخدم نوع المنشور هذا: {names}. غيّر هذه الجداول أو احذفها أولًا."],
  "Give the post type a name of 1–100 characters.": ["תנו לסוג הפוסט שם באורך 1–100 תווים.", "أعطِ نوع المنشور اسمًا من 1 إلى 100 حرف."],
  "Another post type already has this name.": ["כבר יש סוג פוסט עם השם הזה.", "يوجد نوع منشور آخر بهذا الاسم."],
  "Choose a format: photo, video, question or news.": ["בחרו פורמט: תמונה, סרטון, שאלה או חדשות.", "اختر صيغة: صورة أو فيديو أو سؤال أو أخبار."],
  "Choose a source of the same format as this post type.": ["בחרו מקור מאותו פורמט כמו סוג הפוסט.", "اختر مصدرًا بنفس صيغة نوع المنشور."],
  "A maximum of 30 post types is supported.": ["אפשר עד 30 סוגי פוסטים.", "الحد الأقصى 30 نوع منشور."],
  "This post type no longer exists.": ["סוג הפוסט הזה כבר לא קיים.", "نوع المنشور هذا لم يعد موجودًا."],
  "A post type keeps its format. Add a new post type for another format.": ["סוג פוסט שומר על הפורמט שלו. הוסיפו סוג פוסט חדש לפורמט אחר.", "يحتفظ نوع المنشور بصيغته. أضف نوع منشور جديدًا لصيغة أخرى."],
  "This post type changed in another session. Discard your changes to load the saved version before editing again.": ["סוג הפוסט השתנה בחלון אחר. בטלו את השינויים כדי לטעון את הגרסה השמורה לפני שתערכו שוב.", "تغيّر نوع المنشور في جلسة أخرى. تجاهل تغييراتك لتحميل النسخة المحفوظة قبل التعديل مرة أخرى."],
  "AI model": ["מודל AI", "نموذج الذكاء الاصطناعي"],
  "Extra instructions (optional)": ["הנחיות נוספות לתזמון הזה (לא חובה)", "تعليمات إضافية لهذا الجدول (اختياري)"],
  "Added to the caption prompt for posts from this schedule only, e.g. audience, topic or a signature.": ["נוסף להנחיות כתיבת הפוסט רק לפוסטים מהתזמון הזה, למשל קהל יעד, נושא או חתימה.", "تُضاف إلى تعليمات كتابة المنشور لمنشورات هذا الجدول فقط، مثل الجمهور أو الموضوع أو التوقيع."],
  "Extra instructions": ["הנחיות נוספות", "تعليمات إضافية"],
  "Sources": ["מקורות", "المصادر"],
  "Source": ["מקור", "المصدر"],
  "Add a source": ["הוספת מקור", "إضافة مصدر"],
  "Edit source": ["עריכת מקור", "تعديل المصدر"],
  "Question forms": ["טפסי שאלות", "نماذج الأسئلة"],
  "Delete {name}": ["מחיקת {name}", "حذف {name}"],
  "Shared Google Drive folders. Each holds photos, videos or question forms. You choose one when you create a post or a schedule.": ["תיקיות משותפות ב־Google Drive. כל תיקייה מכילה תמונות, סרטונים או טפסי שאלות. בוחרים אחת כשיוצרים פוסט או תזמון.", "مجلدات مشتركة في Google Drive. يحتوي كل مجلد على صور أو فيديوهات أو نماذج أسئلة. تختار واحدًا عند إنشاء منشور أو جدول."],
  "No sources yet. Add a shared Google Drive folder to get started.": ["עדיין אין מקורות. הוסיפו תיקייה משותפת מ־Google Drive כדי להתחיל.", "لا توجد مصادر بعد. أضف مجلدًا مشتركًا من Google Drive للبدء."],
  "These come from your earlier folder settings. They are saved as sources the first time you change one.": ["המקורות האלה מגיעים מהגדרות התיקיות הקודמות שלכם. הם יישמרו כמקורות בפעם הראשונה שתשנו אחד מהם.", "هذه المصادر مأخوذة من إعدادات المجلدات السابقة. تُحفظ كمصادر في أول مرة تغيّر فيها أحدها."],
  "A shared Google Drive folder for one post format.": ["תיקייה משותפת ב־Google Drive לסוג פוסט אחד.", "مجلد مشترك في Google Drive لنوع منشور واحد."],
  "Source name": ["שם המקור", "اسم المصدر"],
  "e.g. Lesson photos": ["למשל: תמונות מהשיעורים", "مثلًا: صور الدروس"],
  "Google Drive folder link": ["קישור לתיקייה ב־Google Drive", "رابط مجلد Google Drive"],
  "Paste the folder’s share link or its folder ID. Share the folder with the service account email.": ["הדביקו את קישור השיתוף של התיקייה או את מזהה התיקייה. שתפו את התיקייה עם כתובת המייל של חשבון השירות.", "الصق رابط مشاركة المجلد أو معرّف المجلد. شارك المجلد مع البريد الإلكتروني لحساب الخدمة."],
  "What it holds": ["מה יש בתיקייה", "محتوى المجلد"],
  "Save source": ["שמירת מקור", "حفظ المصدر"],
  "Saving your source…": ["שומר את המקור…", "جارٍ حفظ المصدر…"],
  "Source saved": ["המקור נשמר", "تم حفظ المصدر"],
  "Delete source": ["מחיקת מקור", "حذف المصدر"],
  "Deleting your source…": ["מוחק את המקור…", "جارٍ حذف المصدر…"],
  "Source deleted": ["המקור נמחק", "تم حذف المصدر"],
  "Keep source": ["השארת המקור", "الإبقاء على المصدر"],
  "Delete this source?": ["למחוק את המקור הזה?", "حذف هذا المصدر؟"],
  "New posts will no longer be picked from “{name}”. The Google Drive folder itself is not changed.": ["פוסטים חדשים כבר לא ייבחרו מתוך „{name}”. התיקייה עצמה ב־Google Drive לא משתנה.", "لن تُختار المنشورات الجديدة من «{name}» بعد الآن. لا يتغير مجلد Google Drive نفسه."],
  "This source is still in use": ["המקור הזה עדיין בשימוש", "هذا المصدر ما زال قيد الاستخدام"],
  "This source is used by: {names}. Choose another source for those schedules first.": ["המקור הזה משמש את: {names}. בחרו קודם מקור אחר לתזמונים האלה.", "يستخدم هذا المصدرَ: {names}. اختر مصدرًا آخر لهذه الجداول أولًا."],
  "Got it": ["הבנתי", "حسنًا"],
  "No source for this format yet": ["עדיין אין מקור לסוג הזה", "لا يوجد مصدر لهذا النوع بعد"],
  "The Google Drive folder this schedule picks from. It starts as the post type’s source. Add folders in Settings.": ["התיקייה ב־Google Drive שממנה התזמון הזה בוחר. בהתחלה זה המקור של סוג הפוסט. מוסיפים תיקיות בהגדרות.", "مجلد Google Drive الذي يختار منه هذا الجدول. في البداية هو مصدر نوع المنشور. أضف المجلدات من الإعدادات."],
  "Choose a post type for this schedule.": ["בחרו סוג פוסט לתזמון הזה.", "اختر نوع منشور لهذا الجدول."],
  "Give the source a name of 1–100 characters.": ["תנו למקור שם באורך 1–100 תווים.", "أعطِ المصدر اسمًا من 1 إلى 100 حرف."],
  "Paste a Google Drive folder link (https://drive.google.com/drive/folders/…) or a folder ID.": ["הדביקו קישור לתיקייה ב־Google Drive (https://drive.google.com/drive/folders/…) או מזהה תיקייה.", "الصق رابط مجلد في Google Drive (https://drive.google.com/drive/folders/…) أو معرّف مجلد."],
  "Choose whether this source holds photos, videos, or question forms.": ["בחרו אם במקור הזה יש תמונות, סרטונים או טפסי שאלות.", "اختر ما إذا كان هذا المصدر يحتوي على صور أو فيديوهات أو نماذج أسئلة."],
  "A maximum of 30 sources is supported.": ["אפשר לשמור עד 30 מקורות.", "يمكن حفظ 30 مصدرًا كحد أقصى."],
  "This source no longer exists.": ["המקור הזה כבר לא קיים.", "هذا المصدر لم يعد موجودًا."],
  "Choose a source for this post format.": ["בחרו מקור לסוג הפוסט הזה.", "اختر مصدرًا لنوع المنشور هذا."],
  "Give the source a name, a Google Drive folder link and a post format.": ["תנו למקור שם, קישור לתיקייה ב־Google Drive וסוג פוסט.", "أعطِ المصدر اسمًا ورابط مجلد Google Drive ونوع منشور."],
  "Choose a source to delete.": ["בחרו מקור למחיקה.", "اختر مصدرًا لحذفه."],
  "Extra instructions must be text of up to 2,000 characters.": ["ההנחיות הנוספות צריכות להיות טקסט של עד 2,000 תווים.", "يجب أن تكون التعليمات الإضافية نصًا حتى 2,000 حرف."],
  "One model for every post": ["מודל אחד לכל הפוסטים", "نموذج واحد لكل المنشورات"],
  "Used for photos, videos, questions, uploaded media, news selection and news captions, including scheduled generation.": ["משמש לתמונות, סרטונים, שאלות, קבצים שהועלו, בחירת חדשות וכתיבת פוסטים חדשותיים, כולל יצירה מתוזמנת.", "يُستخدم للصور والفيديو والأسئلة والوسائط المرفوعة واختيار الأخبار وكتابة نصوصها، بما في ذلك الإنشاء المجدول."],
  "Models retrieved from OpenAI: {date}.": ["המודלים נטענו מ־OpenAI: {date}.", "تم جلب النماذج من OpenAI: {date}."],
  "Refresh to load the text models available to your OpenAI account.": ["רעננו כדי לטעון את מודלי הטקסט הזמינים בחשבון OpenAI שלכם.", "حدّث القائمة لتحميل نماذج النص المتاحة لحسابك في OpenAI."],
  "Refresh models": ["רענון מודלים", "تحديث النماذج"],
  "Shared OpenAI model": ["מודל OpenAI משותף", "نموذج OpenAI الموحّد"],
  "Choose a model": ["בחרו מודל", "اختر نموذجًا"],
  "current / saved choice": ["בחירה נוכחית / שמורה", "الاختيار الحالي / المحفوظ"],
  "The list includes text-model candidates. Saving checks compatibility with a small OpenAI request, which may incur a small API charge. Your current model stays active if the check fails.": ["הרשימה כוללת מודלים אפשריים לטקסט. השמירה בודקת תאימות באמצעות בקשה קצרה ל־OpenAI, שעשויה להיות כרוכה בחיוב קטן. אם הבדיקה נכשלת, המודל הנוכחי נשאר פעיל.", "تتضمن القائمة نماذج نص محتملة. يتحقق الحفظ من التوافق بطلب صغير إلى OpenAI قد تترتب عليه تكلفة بسيطة. يبقى النموذج الحالي نشطًا إذا فشل الفحص."],
  "Until you save a shared model, existing per-format settings remain active.": ["עד לשמירת מודל משותף, ההגדרות הקיימות לכל סוג פוסט נשארות פעילות.", "تبقى الإعدادات الحالية لكل نوع منشور فعّالة حتى تحفظ نموذجًا موحّدًا."],
  "Active model": ["המודל הפעיל", "النموذج النشط"],
  "Save model": ["שמירת מודל", "حفظ النموذج"],
  "Fresh from your OpenAI account": ["עדכני מחשבון OpenAI שלכם", "مباشرة من حسابك في OpenAI"],
  "Refresh uses your saved API key in the private worker. Only model names return to this page. Loading may take a minute while the worker starts.": ["הרענון משתמש במפתח ה־API השמור בתהליך הפרטי. רק שמות המודלים חוזרים לעמוד זה. הטעינה עשויה להימשך כדקה עד להפעלת התהליך.", "يستخدم التحديث مفتاح API المحفوظ في المشغّل الخاص. تعود أسماء النماذج فقط إلى هذه الصفحة. قد يستغرق التحميل دقيقة حتى يبدأ المشغّل."],
  "Demo model options are samples. No OpenAI request is made.": ["המודלים בהדגמה הם דוגמאות. לא נשלחת בקשה ל־OpenAI.", "خيارات النماذج في العرض التجريبي أمثلة فقط. لا يُرسل أي طلب إلى OpenAI."],
  "Saving affects future generation. Existing drafts and work already in progress keep their current content and model.": ["השמירה משפיעה על יצירה עתידית. טיוטות קיימות ועבודה שכבר החלה שומרות על התוכן והמודל הנוכחיים.", "يؤثر الحفظ على الإنشاء المستقبلي. تحتفظ المسودات الموجودة والعمل الجاري بمحتواها ونموذجها الحاليين."],
  "Choose the model for all posts": ["בחירת המודל לכל הפוסטים", "اختر النموذج لجميع المنشورات"],
  "Loading models from OpenAI…": ["טוען מודלים מ־OpenAI…", "جارٍ تحميل النماذج من OpenAI…"],
  "OpenAI model list refreshed": ["רשימת המודלים של OpenAI עודכנה", "تم تحديث قائمة نماذج OpenAI"],
  "Checking and saving your model…": ["בודק ושומר את המודל…", "جارٍ فحص النموذج وحفظه…"],
  "Model saved for all future posts": ["המודל נשמר לכל הפוסטים העתידיים", "تم حفظ النموذج لجميع المنشورات المستقبلية"],
  "Edit news prompts": ["עריכת הנחיות לחדשות", "تعديل تعليمات الأخبار"],
  "News prompt stage": ["שלב בהנחיות לחדשות", "مرحلة تعليمات الأخبار"],
  "Select news": ["בחירת חדשות", "اختيار الأخبار"],
  "Write caption": ["כתיבת הפוסט", "كتابة النص"],
  "News selection prompt": ["הנחיות לבחירת חדשות", "تعليمات اختيار الأخبار"],
  "Tell Alfred which stories to prioritize: topics, local or global relevance, and editorial preferences. Search filters and the ranking output format are applied automatically. Caption style affects writing only.": ["הגדירו לאלפרד אילו סיפורים להעדיף: נושאים, רלוונטיות מקומית או עולמית והעדפות עריכה. מסנני החיפוש ופורמט הדירוג מיושמים אוטומטית. סגנון הפוסט משפיע רק על הכתיבה.", "حدّد لألفريد الأخبار التي يمنحها الأولوية: المواضيع والأهمية المحلية أو العالمية والتفضيلات التحريرية. تُطبّق مرشحات البحث وتنسيق نتائج الترتيب تلقائيًا. يؤثر أسلوب المنشور على الكتابة فقط."],
  "OpenAI model request failed. Check your API key, model access and billing, then try again.": ["בקשת המודל נכשלה. בדקו את מפתח ה־API, הגישה למודל והחיוב, ונסו שוב.", "فشل طلب نموذج OpenAI. تحقّق من مفتاح API والوصول إلى النموذج والفوترة، ثم حاول مجددًا."],
  "The model changed in another session. Discard your change and choose again.": ["המודל השתנה בחיבור אחר. בטלו את השינוי ובחרו מחדש.", "تغيّر النموذج في جلسة أخرى. تجاهل التغيير واختر مجددًا."],
  "Choose a model from the refreshed OpenAI list.": ["בחרו מודל מרשימת OpenAI המעודכנת.", "اختر نموذجًا من قائمة OpenAI المحدّثة."],

  "News Post": ["פוסט חדשות", "منشور إخباري"],
  "Find a story worth sharing": ["מוצאים סיפור ששווה לשתף", "اعثر على خبر يستحق المشاركة"],
  "Search recent news from Israel and around the world. Alfred picks an interesting story and prepares a caption with the original article or video preview.": ["חיפוש חדשות עדכניות מישראל ומהעולם. אלפרד בוחר סיפור מעניין ומכין טקסט עם תצוגה מקדימה של הכתבה או הסרטון המקוריים.", "ابحث في الأخبار الحديثة من إسرائيل والعالم. يختار ألفريد خبرًا مثيرًا للاهتمام ويجهّز نصًا مع معاينة المقال أو الفيديو الأصلي."],
  "Road safety & accidents": ["בטיחות בדרכים ותאונות", "السلامة المرورية والحوادث"],
  "Rules & regulations": ["חוקים ותקנות", "القوانين واللوائح"],
  "New cars & technology": ["דגמים חדשים וטכנולוגיה", "السيارات الجديدة والتكنولوجيا"],
  "Transport & mobility": ["תחבורה וניידות", "النقل والتنقّل"],
  "Find news & prepare post": ["חיפוש חדשות והכנת פוסט", "ابحث عن خبر وجهّز منشورًا"],
  "Searches the past week. Review the story, source date, and caption before publishing.": ["מחפש בשבוע האחרון. לפני הפרסום, בדקו את הסיפור, תאריך המקור והטקסט.", "يبحث في أخبار الأسبوع الماضي. راجع الخبر وتاريخ المصدر والنص قبل النشر."],
  "Searching news and preparing your post…": ["מחפש חדשות ומכין את הפוסט…", "جارٍ البحث عن الأخبار وتجهيز منشورك…"],
  "News source": ["מקור החדשות", "مصدر الخبر"],
  "Israel": ["ישראל", "إسرائيل"],
  "World": ["העולם", "العالم"],
  "Source date: {date}": ["תאריך המקור: {date}", "تاريخ المصدر: {date}"],
  "Shares the original article or video as a link. Facebook controls its final preview.": ["משתף קישור לכתבה או לסרטון המקוריים. פייסבוק קובע את התצוגה המקדימה הסופית.", "يشارك رابط المقال أو الفيديو الأصلي. يحدّد فيسبوك المعاينة النهائية."],
  "Watch original video": ["צפייה בסרטון המקורי", "شاهد الفيديو الأصلي"],
  "Read original article": ["קריאת הכתבה המקורית", "اقرأ المقال الأصلي"],
  "News prompt": ["הנחיות לפוסט חדשות", "تعليمات المنشور الإخباري"],
  "News captions use the selected reporting. The source link and accuracy rules are added automatically.": ["טקסט החדשות מבוסס על הדיווח שנבחר. קישור המקור וכללי הדיוק מתווספים אוטומטית.", "يعتمد النص الإخباري على التقرير المختار. يُضاف رابط المصدر وقواعد الدقة تلقائيًا."],
  "Recent stories, ready to share.": ["חדשות עדכניות, מוכנות לשיתוף.", "أخبار حديثة، جاهزة للمشاركة."],
  "Tavily API key": ["מפתח API של Tavily", "مفتاح Tavily API"],
  "Paste a new Tavily API key": ["הדביקו מפתח Tavily API חדש", "ألصق مفتاح Tavily API جديدًا"],
  "Used to search news and find article images. Search usage is billed to your Tavily account.": ["משמש לחיפוש חדשות ותמונות מהכתבות. עלות החיפוש מחויבת בחשבון Tavily שלך.", "يُستخدم للبحث عن الأخبار وصور المقالات. تُحتسب تكلفة البحث على حسابك في Tavily."],
  "Add a Tavily API key in Settings to create news posts.": ["יש להוסיף מפתח Tavily API בהגדרות כדי ליצור פוסטים של חדשות.", "أضف مفتاح Tavily API في الإعدادات لإنشاء منشورات إخبارية."],
  "The Tavily API key is invalid. Update it in Settings.": ["מפתח Tavily API אינו תקין. עדכנו אותו בהגדרות.", "مفتاح Tavily API غير صالح. حدّثه في الإعدادات."],
  "Tavily search usage is currently limited. Check your Tavily account and try again.": ["השימוש בחיפוש Tavily מוגבל כרגע. בדקו את חשבון Tavily ונסו שוב.", "استخدام بحث Tavily محدود حاليًا. تحقّق من حسابك وحاول مجددًا."],
  "News search is temporarily unavailable. Try again.": ["חיפוש החדשות אינו זמין כרגע. נסו שוב.", "البحث عن الأخبار غير متاح مؤقتًا. حاول مجددًا."],
  "Tavily returned an unexpected response. Try again.": ["התקבלה תשובה לא צפויה מ-Tavily. נסו שוב.", "أعاد Tavily استجابة غير متوقعة. حاول مجددًا."],
  "No fresh, unused transport news was found. Try again later.": ["לא נמצאו חדשות תחבורה עדכניות שטרם נבחרו. נסו שוב מאוחר יותר.", "لم يتم العثور على أخبار نقل حديثة لم تُستخدم بعد. حاول لاحقًا."],
  "The news selection could not be prepared. Try again.": ["לא ניתן היה לבחור כתבה. נסו שוב.", "تعذّر اختيار الخبر. حاول مجددًا."],
  "No recent news story with a usable preview image was found. Try again.": ["לא נמצאה כתבה עדכנית עם תמונה מתאימה לתצוגה מקדימה. נסו שוב.", "لم يتم العثور على خبر حديث بصورة مناسبة للمعاينة. حاول مجددًا."],
  "The news caption could not be prepared. Try again.": ["לא ניתן היה להכין את טקסט החדשות. נסו שוב.", "تعذّر تجهيز النص الإخباري. حاول مجددًا."],
  "Caption style": ["סגנון הטקסט", "أسلوب النص"],
  "Saved style": ["הסגנון השמור", "الأسلوب المحفوظ"],
  "Neutral": ["ניטרלי", "محايد"],
  "Funny": ["מצחיק", "مرح"],
  "Friendly": ["ידידותי", "ودود"],
  "Professional": ["מקצועי", "مهني"],
  "Educational": ["לימודי", "تعليمي"],
  "Motivational": ["מעורר מוטיבציה", "تحفيزي"],
  "Storytelling": ["סיפורי", "قصصي"],
  "Promotional": ["שיווקי", "ترويجي"],
  "Use your saved writing instructions.": ["לפי הנחיות הכתיבה השמורות שלך.", "استخدم تعليمات الكتابة المحفوظة."],
  "Clear, straightforward, and balanced.": ["ברור, ענייני ומאוזן.", "واضح ومباشر ومتوازن."],
  "Light humor and a playful touch.": ["הומור קליל ונגיעה משעשעת.", "فكاهة خفيفة ولمسة مرحة."],
  "Warm and conversational, like a helpful friend.": ["חם ובגובה העיניים, כמו חבר שעוזר.", "دافئ وعفوي، كحديث صديق مستعد للمساعدة."],
  "Polished, confident, and respectful.": ["מוקפד, בטוח ומכבד.", "مصقول وواثق ومحترم."],
  "A practical tip with a clear explanation.": ["טיפ מעשי עם הסבר ברור.", "نصيحة عملية مع شرح واضح."],
  "Encouraging, positive, and focused on progress.": ["מעודד, חיובי וממוקד בהתקדמות.", "مشجّع وإيجابي ويركّز على التقدّم."],
  "A relatable moment with a useful takeaway.": ["רגע שקל להזדהות איתו ותובנה שימושית.", "موقف قريب من الناس مع فائدة عملية."],
  "Highlight the value and invite people to join.": ["הדגשת הערך והזמנה להצטרף.", "أبرز القيمة وادعُ الناس للانضمام."],
  "Applies to the next caption you generate.": ["יחול על הטקסט הבא שייווצר.", "يُطبّق على النص التالي الذي تنشئه."],
  "Styles the next introduction. The question and answers stay unchanged.": ["יחול על הפתיח הבא. השאלה והתשובות נשארות ללא שינוי.", "يُطبّق على المقدمة التالية. يبقى السؤال والإجابات دون تغيير."],
  "Generated style: {style}": ["סגנון הטקסט שנוצר: {style}", "أسلوب النص المُنشأ: {style}"],
  "Choose a valid caption style.": ["יש לבחור סגנון טקסט מהרשימה.", "اختر أسلوبًا صالحًا للنص."],
  "Or use your camera": ["או באמצעות המצלמה", "أو استخدم الكاميرا"],
  "Take photo": ["צילום תמונה", "التقاط صورة"],
  "Record video": ["הקלטת סרטון", "تسجيل فيديو"],
  "A clear head. A full content calendar. A little time back.": [
    "ראש שקט. לוח פרסומים מסודר. יותר זמן לעצמך.",
    "راحة بال، وجدول منشورات منظم، ووقت أكثر لك."
  ],
  "A close preview of your post. Facebook may display media and line breaks differently.": [
    "תצוגה מקדימה של הפוסט. בפייסבוק ייתכנו הבדלים בתצוגת המדיה ובמעברי השורות.",
    "معاينة قريبة من منشورك. قد يعرض فيسبوك الوسائط وفواصل الأسطر بشكل مختلف."
  ],
  "A few words are enough. Your description and saved writing instructions guide the caption.": [
    "מספיקות כמה מילים. התיאור והנחיות הכתיבה השמורות ינחו את יצירת הטקסט.",
    "تكفي بضع كلمات. يوجّه وصفك وتعليمات الكتابة المحفوظة صياغة النص."
  ],
  "A few words away from ready.": [
    "עוד כמה מילים והפוסט מוכן.",
    "بضع كلمات ويصبح المنشور جاهزًا."
  ],
  "A fresh draft starts here": [
    "כאן מתחילה טיוטה חדשה",
    "هنا تبدأ مسودة جديدة"
  ],
  "A fresh perspective is waiting": [
    "מחכות למבט נוסף",
    "بانتظار مراجعتك"
  ],
  "A generation already in progress keeps the prompt it started with.": [
    "יצירה שכבר התחילה תמשיך להשתמש בהנחיות המקוריות שלה.",
    "تستمر عملية الإنشاء الجارية باستخدام التعليمات التي بدأت بها."
  ],
  "A good rhythm goes a long way.": [
    "התמדה קטנה עושה הבדל גדול.",
    "الاستمرارية تصنع فرقًا."
  ],
  "A little help finding the right words.": [
    "קצת עזרה במציאת המילים הנכונות.",
    "مساعدة بسيطة لاختيار الكلمات المناسبة."
  ],
  "A little more": [
    "קצת יותר",
    "بمزيد من"
  ],
  "A little more consistent.": [
    "קצת יותר עקביות.",
    "مزيد من الاستمرارية."
  ],
  "A little planning. A lot of freedom.": [
    "קצת תכנון. הרבה חופש.",
    "قليل من التخطيط. كثير من الحرية."
  ],
  "A look around your future studio.": [
    "הצצה לסטודיו שלך.",
    "جولة في الاستوديو الخاص بك."
  ],
  "A photo from your Drive folder, with a fresh Hebrew caption.": [
    "תמונה מתיקיית Drive שלך, עם טקסט חדש בעברית.",
    "صورة من مجلد Drive الخاص بك، مع نص جديد بالعبرية."
  ],
  "A question and its image from Google Forms, with the original answers.": [
    "שאלה ותמונה מ־Google Forms, עם התשובות המקוריות.",
    "سؤال وصورته من Google Forms، مع الإجابات الأصلية."
  ],
  "A recurring time for your next great post.": [
    "מועד קבוע לפוסט הבא שלך.",
    "موعد متكرر لمنشورك القادم."
  ],
  "A rhythm that works for you": [
    "קצב שמתאים לך",
    "وتيرة تناسبك"
  ],
  "A separate prompt for each post format.": [
    "הנחיות נפרדות לכל סוג פוסט.",
    "تعليمات مستقلة لكل نوع من المنشورات."
  ],
  "A space of your own.": [
    "מרחב משלך.",
    "مساحتك الخاصة."
  ],
  "A video from your Drive folder, with a caption to match.": [
    "סרטון מתיקיית Drive שלך, עם טקסט מתאים.",
    "فيديو من مجلد Drive الخاص بك، مع نص مناسب."
  ],
  "AI prompts": [
    "הנחיות לבינה המלאכותית",
    "تعليمات الذكاء الاصطناعي"
  ],
  "API key": [
    "מפתח API",
    "مفتاح API"
  ],
  "Active": [
    "פעיל",
    "نشط"
  ],
  "Active schedules": [
    "תזמונים פעילים",
    "جداول نشطة"
  ],
  "Activity": [
    "פעילות",
    "النشاط"
  ],
  "Add a recurring schedule or choose a time for a finished draft.": [
    "אפשר להוסיף תזמון קבוע או לבחור מועד לטיוטה מוכנה.",
    "أضف جدولًا متكررًا أو اختر موعدًا لمسودة جاهزة."
  ],
  "Add a schedule": [
    "הוספת תזמון",
    "إضافة جدول"
  ],
  "Add your first schedule. You can prepare drafts or publish automatically.": [
    "אפשר להוסיף תזמון ראשון להכנת טיוטות או לפרסום אוטומטי.",
    "أضف جدولك الأول لإعداد المسودات أو النشر التلقائي."
  ],
  "All activity": [
    "כל הפעילות",
    "كل النشاط"
  ],
  "Auto-publish": [
    "פרסום אוטומטי",
    "نشر تلقائي"
  ],
  "Blank fields keep existing values.": [
    "שדות ריקים משאירים את הערכים הקיימים.",
    "تبقى القيم الحالية كما هي عند ترك الحقول فارغة."
  ],
  "CREATE & PREVIEW": [
    "יצירה ותצוגה מקדימה",
    "الإنشاء والمعاينة"
  ],
  "Cancel": [
    "ביטול",
    "إلغاء"
  ],
  "Cancel upload": [
    "ביטול העלאה",
    "إلغاء الرفع"
  ],
  "Caption instructions": [
    "הנחיות לכתיבת הטקסט",
    "تعليمات كتابة النص"
  ],
  "Change a setting or enter a replacement credential to save.": [
    "כדי לשמור, יש לשנות הגדרה או להזין פרטי גישה חדשים.",
    "غيّر إعدادًا أو أدخل بيانات وصول بديلة للحفظ."
  ],
  "Change time": [
    "שינוי מועד",
    "تغيير الموعد"
  ],
  "Check Facebook": [
    "יש לבדוק בפייסבוק",
    "تحقق من فيسبوك"
  ],
  "Checking publication status…": [
    "מצב הפרסום נבדק…",
    "جارٍ التحقق من حالة النشر…"
  ],
  "Checks are requested every 30 minutes, but GitHub can start them late. The latest recurring post catches up within 24 hours; older missed runs need your attention.": [
    "בדיקות מתבקשות כל 30 דקות, אך GitHub עשוי להתחיל אותן באיחור. הפרסום הקבוע האחרון יושלם בתוך 24 שעות; מועדים ישנים יותר שהוחמצו דורשים בדיקה.",
    "تُطلب عمليات التحقق كل 30 دقيقة، لكن GitHub قد يتأخر في بدئها. يُستدرك آخر منشور متكرر خلال 24 ساعة؛ أما المواعيد الأقدم الفائتة فتحتاج إلى مراجعتك."
  ],
  "Checks are requested every 30 minutes. Delayed posts can catch up within 24 hours.": [
    "בדיקות מתבקשות כל 30 דקות. פרסומים שהתעכבו יכולים להתבצע בתוך 24 שעות.",
    "تُطلب عمليات التحقق كل 30 دقيقة. يمكن استدراك المنشورات المتأخرة خلال 24 ساعة."
  ],
  "Choose a JPG, PNG, WebP, MP4, or MOV file.": [
    "יש לבחור קובץ JPG, PNG, WebP, MP4 או MOV.",
    "اختر ملفًا بصيغة JPG أو PNG أو WebP أو MP4 أو MOV."
  ],
  "Choose a time in Israel. Your post will publish at the next schedule check after that time.": [
    "יש לבחור מועד לפי שעון ישראל. הפוסט יפורסם בבדיקת התזמונים הבאה לאחר מועד זה.",
    "اختر موعدًا بتوقيت إسرائيل. سيُنشر منشورك في أول تحقق من الجدول بعد ذلك الموعد."
  ],
  "Choose a time in the future.": [
    "יש לבחור מועד עתידי.",
    "اختر موعدًا في المستقبل."
  ],
  "Choose an image or video": [
    "בחירת תמונה או סרטון",
    "اختيار صورة أو فيديو"
  ],
  "Choose an image or video and describe it in a few words.": [
    "יש לבחור תמונה או סרטון ולהוסיף תיאור קצר.",
    "اختر صورة أو فيديو وأضف وصفًا قصيرًا."
  ],
  "Choose at least one day.": [
    "יש לבחור לפחות יום אחד.",
    "اختر يومًا واحدًا على الأقل."
  ],
  "Choose the file again.": [
    "יש לבחור את הקובץ מחדש.",
    "اختر الملف مرة أخرى."
  ],
  "Choose your source": [
    "בחירת מקור התוכן",
    "اختر مصدر المحتوى"
  ],
  "Close dialog": [
    "סגירת החלון",
    "إغلاق النافذة"
  ],
  "Close or refresh this tab to lock the studio.": [
    "סגירה או רענון של הלשונית ינעלו את הסטודיו.",
    "أغلق علامة التبويب أو أعد تحميلها لقفل الاستوديو."
  ],
  "Coming up next": [
    "הבאים בתור",
    "القادم قريبًا"
  ],
  "Comment": [
    "תגובה",
    "تعليق"
  ],
  "Complete": [
    "הושלם",
    "مكتمل"
  ],
  "Configured": [
    "מוגדר",
    "مُعدّ"
  ],
  "Connections": [
    "חיבורים",
    "الاتصالات"
  ],
  "Create a photo, video, or question post to get started.": [
    "כדי להתחיל, אפשר ליצור פוסט עם תמונה, סרטון או שאלה.",
    "ابدأ بإنشاء منشور بصورة أو فيديو أو سؤال."
  ],
  "Create a post": [
    "יצירת פוסט",
    "إنشاء منشور"
  ],
  "Creates a preview. You decide when to publish.": [
    "יוצר תצוגה מקדימה. מועד הפרסום בידיך.",
    "ينشئ معاينة. أنت تختار وقت النشر."
  ],
  "Creating your draft…": [
    "הטיוטה נוצרת…",
    "جارٍ إنشاء المسودة…"
  ],
  "Credentials are encrypted in your browser and saved in your private repository’s GitHub Secrets.": [
    "פרטי הגישה מוצפנים בדפדפן ונשמרים ב־GitHub Secrets במאגר הפרטי שלך.",
    "تُشفّر بيانات الوصول في متصفحك وتُحفظ في GitHub Secrets في مستودعك الخاص."
  ],
  "Credentials saved securely in GitHub Secrets": [
    "פרטי הגישה נשמרו בבטחה ב־GitHub Secrets",
    "حُفظت بيانات الوصول بأمان في GitHub Secrets"
  ],
  "Credentials simulated. Nothing was saved.": [
    "שמירת פרטי הגישה הודגמה. דבר לא נשמר.",
    "تمت محاكاة حفظ بيانات الوصول. لم يُحفظ أي شيء."
  ],
  "Date & time · Asia/Jerusalem": [
    "תאריך ושעה · שעון ישראל",
    "التاريخ والوقت · توقيت إسرائيل"
  ],
  "Default prompt": [
    "הנחיות ברירת המחדל",
    "التعليمات الافتراضية"
  ],
  "Delayed posts stay on the schedule.": [
    "פרסומים שהתעכבו נשארים בתזמון.",
    "تبقى المنشورات المتأخرة في الجدول."
  ],
  "Delete draft": [
    "מחיקת טיוטה",
    "حذف المسودة"
  ],
  "Delete schedule": [
    "מחיקת תזמון",
    "حذف الجدول"
  ],
  "Deleted": [
    "נמחק",
    "محذوف"
  ],
  "Deleting your draft…": [
    "הטיוטה נמחקת…",
    "جارٍ حذف المسودة…"
  ],
  "Demo": [
    "הדגמה",
    "تجريبي"
  ],
  "Demo in progress": [
    "הדגמה בתהליך",
    "المحاكاة قيد التنفيذ"
  ],
  "Demo mode": [
    "מצב הדגמה",
    "وضع تجريبي"
  ],
  "Demo preview": [
    "תצוגת הדגמה",
    "معاينة تجريبية"
  ],
  "Demo saves are temporary. Generated demo captions remain sample text.": [
    "שמירות במצב הדגמה הן זמניות. הטקסטים שנוצרים בו נשארים טקסטים לדוגמה.",
    "الحفظ في الوضع التجريبي مؤقت. تظل النصوص المُنشأة فيه أمثلة تجريبية."
  ],
  "Demo workspace": [
    "מרחב הדגמה",
    "مساحة تجريبية"
  ],
  "Describe your image or video": [
    "תיאור התמונה או הסרטון",
    "وصف الصورة أو الفيديو"
  ],
  "Describe your preferred language, tone, caption length, contact details, and call to action.": [
    "אפשר לציין שפה, סגנון, אורך טקסט, פרטי קשר והנעה לפעולה.",
    "حدد اللغة والأسلوب وطول النص وبيانات الاتصال والدعوة إلى اتخاذ إجراء."
  ],
  "Discard changes": [
    "ביטול השינויים",
    "تجاهل التغييرات"
  ],
  "Download video if playback is unavailable": [
    "הורדת הסרטון אם הניגון אינו זמין",
    "تنزيل الفيديو إذا تعذر تشغيله"
  ],
  "Downloading the saved video for playback.": [
    "הסרטון השמור יורד לצורך ניגון.",
    "جارٍ تنزيل الفيديو المحفوظ لتشغيله."
  ],
  "Draft": [
    "טיוטה",
    "مسودة"
  ],
  "Draft deleted": [
    "הטיוטה נמחקה",
    "حُذفت المسودة"
  ],
  "Draft saved": [
    "הטיוטה נשמרה",
    "حُفظت المسودة"
  ],
  "Drafts to review": [
    "טיוטות לבדיקה",
    "مسودات للمراجعة"
  ],
  "Due posts set to publish will be sent to Facebook. Draft-only tasks will prepare a draft for review.": [
    "פוסטים שהגיע מועד פרסומם יישלחו לפייסבוק. משימות להכנת טיוטות יכינו טיוטה לבדיקה.",
    "ستُرسل المنشورات المستحقة للنشر إلى فيسبوك. أما مهام المسودات فستُعدّ مسودة للمراجعة."
  ],
  "Edit": [
    "עריכה",
    "تعديل"
  ],
  "Edit schedule": [
    "עריכת תזמון",
    "تعديل الجدول"
  ],
  "Edit your rhythm": [
    "עריכת התזמון הקבוע",
    "تعديل جدولك المتكرر"
  ],
  "Edited": [
    "נערך",
    "مُعدّل"
  ],
  "Enable": [
    "הפעלה",
    "تفعيل"
  ],
  "Enter a prompt of 1–8,000 characters.": [
    "יש להזין הנחיות באורך של 1–8,000 תווים.",
    "أدخل تعليمات من حرف واحد إلى 8,000 حرف."
  ],
  "Enter a valid Google service account JSON file.": [
    "יש להזין קובץ JSON תקין של חשבון שירות של Google.",
    "أدخل ملف JSON صالحًا لحساب خدمة Google."
  ],
  "Enter your password to open your studio.": [
    "יש להזין סיסמה כדי להיכנס לסטודיו.",
    "أدخل كلمة المرور لفتح الاستوديو."
  ],
  "Every post has a story.": [
    "לכל פוסט יש סיפור.",
    "لكل منشور قصة."
  ],
  "Existing resources": [
    "תוכן קיים",
    "موارد موجودة"
  ],
  "Exit demo": [
    "יציאה מההדגמה",
    "الخروج من التجربة"
  ],
  "Explore the demo": [
    "כניסה להדגמה",
    "استكشاف النسخة التجريبية"
  ],
  "Facebook accepted your post": [
    "פייסבוק קיבל את הפוסט",
    "استلم فيسبوك منشورك"
  ],
  "Facebook page": [
    "עמוד פייסבוק",
    "صفحة فيسبوك"
  ],
  "Facebook page ID": [
    "מזהה עמוד פייסבוק",
    "معرّف صفحة فيسبوك"
  ],
  "Filter activity": [
    "סינון פעילות",
    "تصفية النشاط"
  ],
  "Find your rhythm": [
    "מציאת הקצב שלך",
    "ابحث عن وتيرتك"
  ],
  "For example: Practicing parallel parking with a beginner.": [
    "לדוגמה: תרגול חניה במקביל עם תלמיד מתחיל.",
    "مثلًا: التدرب على الركن الموازي مع متعلم مبتدئ."
  ],
  "Fri": [
    "ו׳",
    "الجمعة"
  ],
  "Future recurring runs will stop. Drafts already created will stay in your workspace.": [
    "הרצות קבועות עתידיות ייפסקו. טיוטות שכבר נוצרו יישארו במרחב העבודה.",
    "ستتوقف عمليات التشغيل المتكررة القادمة. ستبقى المسودات المُنشأة في مساحة عملك."
  ],
  "Generate": [
    "יצירה",
    "إنشاء"
  ],
  "Generate a post or open a saved draft to edit the caption.": [
    "אפשר ליצור פוסט או לפתוח טיוטה שמורה כדי לערוך את הטקסט.",
    "أنشئ منشورًا أو افتح مسودة محفوظة لتعديل النص."
  ],
  "Generate and publish": [
    "יצירה ופרסום",
    "إنشاء ونشر"
  ],
  "Generate and publish automatically": [
    "יצירה ופרסום אוטומטיים",
    "الإنشاء والنشر تلقائيًا"
  ],
  "Generate caption": [
    "יצירת טקסט",
    "إنشاء النص"
  ],
  "GitHub is taking longer to start. Your request is already sent; no need to submit it again.": [
    "GitHub מתעכב בהתחלה. הבקשה כבר נשלחה ואין צורך לשלוח אותה שוב.",
    "يتأخر GitHub في بدء التنفيذ. أُرسل طلبك بالفعل؛ لا حاجة لإرساله مجددًا."
  ],
  "GitHub may take a few minutes to start. Keep this tab open; it updates automatically.": [
    "ייתכן שיחלפו כמה דקות עד ש־GitHub יתחיל. יש להשאיר את הלשונית פתוחה; היא מתעדכנת אוטומטית.",
    "قد يستغرق GitHub بضع دقائق لبدء التنفيذ. اترك علامة التبويب مفتوحة؛ ستتحدث تلقائيًا."
  ],
  "Give this post its moment.": [
    "בחירת הרגע לפוסט הזה.",
    "اختر موعد هذا المنشور."
  ],
  "Good content.": [
    "תוכן טוב.",
    "محتوى جيد."
  ],
  "Good ideas, ready to share.": [
    "רעיונות טובים, מוכנים לשיתוף.",
    "أفكار جيدة، جاهزة للمشاركة."
  ],
  "Hebrew supported": [
    "תמיכה בעברית",
    "يدعم العبرية"
  ],
  "Hide": [
    "הסתרה",
    "إخفاء"
  ],
  "Images can be up to 10 MB and videos up to 50 MB. Choose a smaller file.": [
    "תמונות יכולות להיות עד 10 MB וסרטונים עד 50 MB. יש לבחור קובץ קטן יותר.",
    "الحد الأقصى للصور 10 MB وللفيديوهات 50 MB. اختر ملفًا أصغر."
  ],
  "In progress": [
    "בתהליך",
    "قيد التنفيذ"
  ],
  "Keep draft": [
    "שמירת הטיוטה",
    "الاحتفاظ بالمسودة"
  ],
  "Keep editing": [
    "המשך עריכה",
    "متابعة التعديل"
  ],
  "Keep schedule": [
    "שמירת התזמון",
    "الاحتفاظ بالجدول"
  ],
  "Keep your page active.": [
    "העמוד שלך נשאר פעיל.",
    "حافظ على نشاط صفحتك."
  ],
  "Keep your time for you.": [
    "הזמן שלך נשאר שלך.",
    "واحتفظ بوقتك لنفسك."
  ],
  "LIVE PREVIEW": [
    "תצוגה מקדימה חיה",
    "معاينة مباشرة"
  ],
  "Latest run": [
    "הרצה אחרונה",
    "آخر تشغيل"
  ],
  "Let the current request finish first.": [
    "יש להמתין לסיום הבקשה הנוכחית.",
    "انتظر انتهاء الطلب الحالي أولًا."
  ],
  "Let this idea go?": [
    "למחוק את הטיוטה הזו?",
    "هل تريد حذف هذه المسودة؟"
  ],
  "Like": [
    "אהבתי",
    "إعجاب"
  ],
  "Load saved values to view": [
    "יש לטעון את הערכים השמורים",
    "حمّل القيم المحفوظة لعرضها"
  ],
  "Loading saved connection settings…": [
    "הגדרות החיבור השמורות נטענות…",
    "جارٍ تحميل إعدادات الاتصال المحفوظة…"
  ],
  "Loading your private video…": [
    "הסרטון הפרטי שלך נטען…",
    "جارٍ تحميل فيديوك الخاص…"
  ],
  "Lock studio": [
    "נעילת הסטודיו",
    "قفل الاستوديو"
  ],
  "MAKE YOURSELF AT HOME": [
    "בדיוק כמו בבית",
    "اجعلها مساحتك"
  ],
  "Made for Alfred Kour": [
    "נוצר עבור אלפרד קור",
    "صُمم لألفرد كور"
  ],
  "Main navigation": [
    "ניווט ראשי",
    "التنقل الرئيسي"
  ],
  "Make consistency simple": [
    "תזמון קבוע בקלות",
    "جدولة متكررة بسهولة"
  ],
  "Make it sound like you.": [
    "במילים שלך.",
    "بأسلوبك الخاص."
  ],
  "Make it yours": [
    "עריכה בסגנון שלך",
    "اجعله بأسلوبك"
  ],
  "Make room for consistency": [
    "מקום לעקביות",
    "فسحة للاستمرارية"
  ],
  "Manage schedules": [
    "ניהול תזמונים",
    "إدارة الجداول"
  ],
  "Missed": [
    "הוחמץ",
    "فائت"
  ],
  "Missed · needs attention": [
    "הוחמץ · דורש בדיקה",
    "فائت · يحتاج إلى مراجعة"
  ],
  "Mon": [
    "ב׳",
    "الاثنين"
  ],
  "Move back to drafts": [
    "החזרה לטיוטות",
    "إعادة إلى المسودات"
  ],
  "Needs attention": [
    "דורש בדיקה",
    "يحتاج إلى مراجعة"
  ],
  "Needs pages_manage_posts and pages_read_engagement permission.": [
    "נדרשות הרשאות pages_manage_posts ו־pages_read_engagement.",
    "يلزم منح صلاحيتَي pages_manage_posts وpages_read_engagement."
  ],
  "New drafts and recurring posts use the latest saved prompt. Existing drafts keep the captions you already reviewed.": [
    "טיוטות חדשות ופרסומים קבועים משתמשים בהנחיות השמורות האחרונות. טיוטות קיימות שומרות על הטקסט שכבר נבדק.",
    "تستخدم المسودات الجديدة والمنشورات المتكررة آخر تعليمات محفوظة. تحتفظ المسودات الحالية بالنصوص التي راجعتها."
  ],
  "No completed schedule check recorded yet.": [
    "עדיין לא נרשמה בדיקת תזמונים שהושלמה.",
    "لم يُسجّل أي تحقق مكتمل من الجدول بعد."
  ],
  "No database. No extra account.": [
    "ללא מסד נתונים. ללא חשבון נוסף.",
    "دون قاعدة بيانات أو حساب إضافي."
  ],
  "No published posts yet": [
    "עדיין אין פוסטים שפורסמו",
    "لا توجد منشورات منشورة بعد"
  ],
  "No saved image preview": [
    "אין תצוגה מקדימה שמורה לתמונה",
    "لا توجد معاينة محفوظة للصورة"
  ],
  "No tasks are currently due. You can still request a fresh check.": [
    "כרגע אין משימות שהגיע מועדן. עדיין אפשר לבקש בדיקה חדשה.",
    "لا توجد مهام مستحقة حاليًا. يمكنك طلب تحقق جديد."
  ],
  "Not checked": [
    "טרם נבדק",
    "لم يُفحص بعد"
  ],
  "Not configured": [
    "לא מוגדר",
    "غير مُعدّ"
  ],
  "Nothing here right now": [
    "כרגע אין כאן תוכן",
    "لا يوجد شيء هنا حاليًا"
  ],
  "On your desk": [
    "על שולחן העבודה שלך",
    "على مكتبك"
  ],
  "One password. Your own private workspace.": [
    "סיסמה אחת. מרחב עבודה פרטי משלך.",
    "كلمة مرور واحدة. مساحة عمل خاصة بك."
  ],
  "One-time posts": [
    "פוסטים בתזמון חד־פעמי",
    "منشورات بموعد واحد"
  ],
  "Open GitHub Actions": [
    "פתיחת GitHub Actions",
    "فتح GitHub Actions"
  ],
  "Open drafts": [
    "פתיחת טיוטות",
    "فتح المسودات"
  ],
  "Open full post": [
    "פתיחת הפוסט המלא",
    "فتح المنشور كاملًا"
  ],
  "Open original": [
    "פתיחת המקור",
    "فتح الأصل"
  ],
  "Open original media": [
    "פתיחת קובץ המדיה המקורי",
    "فتح الوسائط الأصلية"
  ],
  "Open studio": [
    "כניסה לסטודיו",
    "فتح الاستوديو"
  ],
  "Open your studio": [
    "כניסה לסטודיו שלך",
    "افتح الاستوديو الخاص بك"
  ],
  "Opening your studio…": [
    "הסטודיו נפתח…",
    "جارٍ فتح الاستوديو…"
  ],
  "Or drop a file here. JPG, PNG, WebP up to 10 MB; MP4 or MOV up to 50 MB.": [
    "אפשר גם לגרור קובץ לכאן. JPG, PNG או WebP עד 10 MB;‏ MP4 או MOV עד 50 MB.",
    "أو اسحب ملفًا إلى هنا. JPG وPNG وWebP حتى 10 MB؛ وMP4 وMOV حتى 50 MB."
  ],
  "Overdue": [
    "באיחור",
    "متأخر"
  ],
  "Overdue tasks, missed runs, and posts needing review stay here until handled. Upcoming posts appear under Scheduled.": [
    "משימות באיחור, הרצות שהוחמצו ופוסטים הדורשים בדיקה נשארים כאן עד לטיפול. פוסטים עתידיים מופיעים תחת מתוזמנים.",
    "تبقى المهام المتأخرة وعمليات التشغيل الفائتة والمنشورات التي تحتاج إلى مراجعة هنا حتى معالجتها. تظهر المنشورات القادمة ضمن المجدولة."
  ],
  "Overdue · waiting for worker": [
    "באיחור · ממתין להרצה",
    "متأخر · بانتظار التنفيذ"
  ],
  "Overview": [
    "סקירה כללית",
    "نظرة عامة"
  ],
  "Page access token": [
    "אסימון גישה לעמוד",
    "رمز الوصول إلى الصفحة"
  ],
  "Password": [
    "סיסמה",
    "كلمة المرور"
  ],
  "Password session active": [
    "חיבור מאומת פעיל",
    "جلسة موثقة نشطة"
  ],
  "Paste a new OpenAI API key": [
    "יש להדביק מפתח API חדש של OpenAI",
    "ألصق مفتاح API جديدًا من OpenAI"
  ],
  "Paste a new page access token": [
    "יש להדביק אסימון גישה חדש לעמוד",
    "ألصق رمز وصول جديدًا للصفحة"
  ],
  "Paste the new service account JSON": [
    "יש להדביק את JSON חשבון השירות החדש",
    "ألصق JSON لحساب الخدمة الجديد"
  ],
  "Paused": [
    "מושהה",
    "متوقف مؤقتًا"
  ],
  "Photo": [
    "תמונה",
    "صورة"
  ],
  "Photo caption model": [
    "מודל לטקסט של תמונות",
    "نموذج نصوص الصور"
  ],
  "Photo folder ID": [
    "מזהה תיקיית תמונות",
    "معرّف مجلد الصور"
  ],
  "Photos": [
    "תמונות",
    "صور"
  ],
  "Pick a format, make it yours, and see exactly what goes out.": [
    "בחירת סוג פוסט, עריכה אישית ותצוגה מדויקת לפני הפרסום.",
    "اختر نوع المنشور وعدّله بأسلوبك وشاهد ما سيُنشر."
  ],
  "Plan, preview, and publish. All in one place.": [
    "תכנון, תצוגה מקדימה ופרסום. הכל במקום אחד.",
    "خطط وعاين وانشر. كل ذلك في مكان واحد."
  ],
  "Playback uses your Google Drive access.": [
    "הניגון משתמש בהרשאות הגישה שלך ל־Google Drive.",
    "يعتمد التشغيل على صلاحيات وصولك إلى Google Drive."
  ],
  "Post caption": [
    "טקסט הפוסט",
    "نص المنشور"
  ],
  "Post type": [
    "סוג הפוסט",
    "نوع المنشور"
  ],
  "Post moved back to drafts": [
    "הפוסט הוחזר לטיוטות",
    "أُعيد المنشور إلى المسودات"
  ],
  "Post preview": [
    "תצוגה מקדימה לפוסט",
    "معاينة المنشور"
  ],
  "Post scheduled": [
    "הפוסט תוזמן",
    "جُدول المنشور"
  ],
  "Post source": [
    "מקור הפוסט",
    "مصدر المنشور"
  ],
  "Posts published": [
    "פוסטים שפורסמו",
    "منشورات منشورة"
  ],
  "Posts published through Alfred Studio appear here with their saved content.": [
    "פוסטים שפורסמו דרך Alfred Studio מופיעים כאן עם התוכן השמור שלהם.",
    "تظهر هنا المنشورات التي نُشرت عبر Alfred Studio مع محتواها المحفوظ."
  ],
  "Powered by GitHub": [
    "מופעל באמצעות GitHub",
    "بدعم من GitHub"
  ],
  "Preferred time": [
    "שעה מועדפת",
    "الوقت المفضل"
  ],
  "Prepare a draft": [
    "הכנת טיוטה",
    "إعداد مسودة"
  ],
  "Prepare a draft for me to review": [
    "הכנת טיוטה לבדיקה שלי",
    "إعداد مسودة لأراجعها"
  ],
  "Prepare draft": [
    "הכנת טיוטה",
    "إعداد مسودة"
  ],
  "Prepare missed draft": [
    "הכנת טיוטה למועד שהוחמץ",
    "إعداد مسودة للموعد الفائت"
  ],
  "Preparing": [
    "בהכנה",
    "قيد الإعداد"
  ],
  "Preparing the missed draft…": [
    "הטיוטה למועד שהוחמץ מוכנה כעת…",
    "جارٍ إعداد مسودة الموعد الفائت…"
  ],
  "Preview a new post": [
    "תצוגה מקדימה לפוסט חדש",
    "معاينة منشور جديد"
  ],
  "Private by design.": [
    "פרטיות מהיסוד.",
    "الخصوصية من الأساس."
  ],
  "Private studio": [
    "סטודיו פרטי",
    "استوديو خاص"
  ],
  "Processing": [
    "בעיבוד",
    "قيد المعالجة"
  ],
  "Prompt format": [
    "סוג ההנחיות",
    "نوع التعليمات"
  ],
  "Prompt saved. New posts will use these instructions.": [
    "ההנחיות נשמרו. פוסטים חדשים ישתמשו בהן.",
    "حُفظت التعليمات. ستُستخدم في المنشورات الجديدة."
  ],
  "Publication status refreshed": [
    "מצב הפרסום עודכן",
    "حُدّثت حالة النشر"
  ],
  "Publish": [
    "פרסום",
    "نشر"
  ],
  "Publish automatically": [
    "פרסום אוטומטי",
    "النشر تلقائيًا"
  ],
  "Publish now": [
    "פרסום עכשיו",
    "النشر الآن"
  ],
  "Publish saved post": [
    "פרסום הפוסט השמור",
    "نشر المنشور المحفوظ"
  ],
  "Publish to Facebook": [
    "פרסום בפייסבוק",
    "النشر على فيسبوك"
  ],
  "Published": [
    "פורסם",
    "منشور"
  ],
  "Publishing": [
    "בפרסום",
    "جارٍ النشر"
  ],
  "Publishing calendar": [
    "לוח פרסומים",
    "تقويم النشر"
  ],
  "Publishing your post…": [
    "הפוסט מתפרסם…",
    "جارٍ نشر منشورك…"
  ],
  "Question": [
    "שאלה",
    "سؤال"
  ],
  "Question caption model": [
    "מודל לטקסט של שאלות",
    "نموذج نصوص الأسئلة"
  ],
  "Question forms folder ID": [
    "מזהה תיקיית טופסי שאלות",
    "معرّف مجلد نماذج الأسئلة"
  ],
  "Questions": [
    "שאלות",
    "أسئلة"
  ],
  "Ready for the next worker check.": [
    "מוכן לבדיקת ההרצה הבאה.",
    "جاهز للتحقق التالي من التنفيذ."
  ],
  "Ready for their moment": [
    "מוכנים לרגע שלהם",
    "جاهزة لموعدها"
  ],
  "Ready for your audience?": [
    "מוכן לקהל שלך?",
    "جاهز لجمهورك؟"
  ],
  "Recent workflow issues": [
    "תקלות אחרונות בתהליכי העבודה",
    "مشكلات التشغيل الأخيرة"
  ],
  "Recurring schedules": [
    "תזמונים קבועים",
    "جداول متكررة"
  ],
  "Recurring schedules · each schedule’s local time": [
    "תזמונים קבועים · לפי השעה המקומית של כל תזמון",
    "جداول متكررة · بالتوقيت المحلي لكل جدول"
  ],
  "Refresh saved values": [
    "רענון הערכים השמורים",
    "تحديث القيم المحفوظة"
  ],
  "Refresh status": [
    "רענון המצב",
    "تحديث الحالة"
  ],
  "Refreshing saved connection settings…": [
    "הגדרות החיבור השמורות מתעדכנות…",
    "جارٍ تحديث إعدادات الاتصال المحفوظة…"
  ],
  "Remove file": [
    "הסרת קובץ",
    "إزالة الملف"
  ],
  "Remove this schedule?": [
    "למחוק את התזמון הזה?",
    "هل تريد حذف هذا الجدول؟"
  ],
  "Removing your schedule…": [
    "התזמון נמחק…",
    "جارٍ حذف الجدول…"
  ],
  "Repeat on": [
    "חזרה בימים",
    "التكرار في"
  ],
  "Replace service account": [
    "החלפת חשבון שירות",
    "استبدال حساب الخدمة"
  ],
  "Request progress": [
    "התקדמות הבקשה",
    "تقدم الطلب"
  ],
  "Restore default": [
    "שחזור ברירת המחדל",
    "استعادة الافتراضي"
  ],
  "Revert edits": [
    "ביטול העריכות",
    "التراجع عن التعديلات"
  ],
  "Review": [
    "בדיקה",
    "مراجعة"
  ],
  "Review post": [
    "בדיקת הפוסט",
    "مراجعة المنشور"
  ],
  "Review the original video attached to this post.": [
    "בדיקת הסרטון המקורי המצורף לפוסט.",
    "راجع الفيديو الأصلي المرفق بهذا المنشور."
  ],
  "Room for your next idea": [
    "מקום לרעיון הבא שלך",
    "مساحة لفكرتك القادمة"
  ],
  "Run due tasks": [
    "הרצת משימות שהגיע מועדן",
    "تشغيل المهام المستحقة"
  ],
  "Run due tasks now": [
    "הרצת המשימות שהגיע מועדן כעת",
    "تشغيل المهام المستحقة الآن"
  ],
  "Run due tasks now?": [
    "להריץ כעת משימות שהגיע מועדן?",
    "هل تريد تشغيل المهام المستحقة الآن؟"
  ],
  "Running due tasks…": [
    "המשימות שהגיע מועדן מורצות…",
    "جارٍ تشغيل المهام المستحقة…"
  ],
  "Sample content. No real posts or API calls.": [
    "תוכן לדוגמה. ללא פרסום אמיתי או קריאות API.",
    "محتوى تجريبي. دون نشر فعلي أو طلبات API."
  ],
  "Sample data only": [
    "נתונים לדוגמה בלבד",
    "بيانات تجريبية فقط"
  ],
  "Sample video preview": [
    "תצוגה מקדימה לסרטון לדוגמה",
    "معاينة فيديو تجريبي"
  ],
  "Sat": [
    "ש׳",
    "السبت"
  ],
  "Save credentials": [
    "שמירת פרטי גישה",
    "حفظ بيانات الوصول"
  ],
  "Save draft": [
    "שמירת טיוטה",
    "حفظ المسودة"
  ],
  "Save each format separately. Restoring a default takes effect after you save it.": [
    "יש לשמור כל סוג בנפרד. שחזור ברירת המחדל ייכנס לתוקף לאחר השמירה.",
    "احفظ كل نوع على حدة. تصبح استعادة الافتراضي نافذة بعد الحفظ."
  ],
  "Save or clear your changes before refreshing saved values.": [
    "יש לשמור או לנקות את השינויים לפני רענון הערכים השמורים.",
    "احفظ تغييراتك أو امسحها قبل تحديث القيم المحفوظة."
  ],
  "Save prompt": [
    "שמירת הנחיות",
    "حفظ التعليمات"
  ],
  "Save schedule": [
    "שמירת תזמון",
    "حفظ الجدول"
  ],
  "Save. Generate. Preview.": [
    "שמירה. יצירה. תצוגה מקדימה.",
    "احفظ. أنشئ. عاين."
  ],
  "Saved connection settings": [
    "הגדרות חיבור שמורות",
    "إعدادات الاتصال المحفوظة"
  ],
  "Saved connection settings refreshed": [
    "הגדרות החיבור השמורות עודכנו",
    "حُدّثت إعدادات الاتصال المحفوظة"
  ],
  "Saved custom prompt": [
    "הנחיות אישיות שמורות",
    "تعليمات مخصصة محفوظة"
  ],
  "Saved draft": [
    "טיוטה שמורה",
    "مسودة محفوظة"
  ],
  "Saved privately for future posts.": [
    "נשמר באופן פרטי לפוסטים עתידיים.",
    "تُحفظ بشكل خاص للمنشورات القادمة."
  ],
  "Saving credentials affects future runs. A workflow already in progress keeps its current keys.": [
    "שמירת פרטי גישה משפיעה על הרצות עתידיות. תהליך שכבר התחיל ממשיך להשתמש במפתחות הקיימים.",
    "يؤثر حفظ بيانات الوصول على عمليات التشغيل القادمة. يحتفظ التشغيل الجاري بمفاتيحه الحالية."
  ],
  "Saving securely…": [
    "נשמר באופן מאובטח…",
    "جارٍ الحفظ بأمان…"
  ],
  "Saving your draft…": [
    "הטיוטה נשמרת…",
    "جارٍ حفظ المسودة…"
  ],
  "Saving your prompt…": [
    "ההנחיות נשמרות…",
    "جارٍ حفظ التعليمات…"
  ],
  "Saving your schedule…": [
    "התזמון נשמר…",
    "جارٍ حفظ الجدول…"
  ],
  "Saving your upload…": [
    "הקובץ שהועלה נשמר…",
    "جارٍ حفظ الملف المرفوع…"
  ],
  "Schedule": [
    "תזמון",
    "الجدولة"
  ],
  "Schedule check finished. Review the results in Schedule and Activity.": [
    "בדיקת התזמונים הסתיימה. אפשר לראות את התוצאות בתזמון ובפעילות.",
    "اكتمل التحقق من الجدول. راجع النتائج في الجدولة والنشاط."
  ],
  "Schedule name": [
    "שם התזמון",
    "اسم الجدول"
  ],
  "Schedule paused": [
    "התזמון הושהה",
    "أُوقف الجدول مؤقتًا"
  ],
  "Schedule post": [
    "תזמון פוסט",
    "جدولة المنشور"
  ],
  "Schedule removed": [
    "התזמון נמחק",
    "حُذف الجدول"
  ],
  "Schedule resumed": [
    "התזמון חודש",
    "استُؤنف الجدول"
  ],
  "Schedule saved": [
    "התזמון נשמר",
    "حُفظ الجدول"
  ],
  "Scheduled": [
    "מתוזמן",
    "مجدول"
  ],
  "Scheduled for": [
    "מתוזמן למועד",
    "مجدول في"
  ],
  "Scheduling your post…": [
    "הפוסט מתוזמן…",
    "جارٍ جدولة منشورك…"
  ],
  "See what’s published, what’s on its way, and what needs a little attention.": [
    "מה פורסם, מה בדרך ומה דורש בדיקה.",
    "شاهد ما نُشر وما هو قادم وما يحتاج إلى مراجعة."
  ],
  "Selected upload preview": [
    "תצוגה מקדימה לקובץ הנבחר",
    "معاينة الملف المختار"
  ],
  "Selected video from Google Drive": [
    "הסרטון הנבחר מ־Google Drive",
    "الفيديو المختار من Google Drive"
  ],
  "Sending request": [
    "הבקשה נשלחת",
    "جارٍ إرسال الطلب"
  ],
  "Sending your request to GitHub. Please keep this tab open.": [
    "הבקשה נשלחת ל־GitHub. יש להשאיר את הלשונית פתוחה.",
    "جارٍ إرسال طلبك إلى GitHub. اترك علامة التبويب مفتوحة."
  ],
  "Service account JSON": [
    "JSON של חשבון השירות",
    "JSON لحساب الخدمة"
  ],
  "Set it up once. Keep showing up for your audience.": [
    "מגדירים פעם אחת. נשארים בקשר עם הקהל.",
    "اضبطه مرة واحدة. وابقَ حاضرًا لجمهورك."
  ],
  "Settings": [
    "הגדרות",
    "الإعدادات"
  ],
  "Settings sections": [
    "קטגוריות הגדרות",
    "أقسام الإعدادات"
  ],
  "Shape the tone, language, and style of each kind of post.": [
    "הגדרת הטון, השפה והסגנון של כל סוג פוסט.",
    "حدد نبرة كل نوع من المنشورات ولغته وأسلوبه."
  ],
  "Share": [
    "שיתוף",
    "مشاركة"
  ],
  "Share each media folder and question form with the service account email.": [
    "יש לשתף כל תיקיית מדיה וטופס שאלות עם כתובת הדוא״ל של חשבון השירות.",
    "شارك كل مجلد وسائط ونموذج أسئلة مع بريد حساب الخدمة."
  ],
  "Show": [
    "הצגה",
    "إظهار"
  ],
  "Show reveals only a replacement key or token you type.": [
    "הצגה חושפת רק מפתח או אסימון חדש שהקלדת.",
    "يكشف زر الإظهار فقط المفتاح أو الرمز البديل الذي تكتبه."
  ],
  "Simulate due tasks": [
    "הדמיית משימות שהגיע מועדן",
    "محاكاة المهام المستحقة"
  ],
  "Simulate publishing": [
    "הדמיית פרסום",
    "محاكاة النشر"
  ],
  "Simulating your request. No real post will be sent.": [
    "הבקשה מודגמת. לא יישלח פוסט אמיתי.",
    "جارٍ محاكاة طلبك. لن يُرسل أي منشور فعلي."
  ],
  "Still running. Some requests take longer; the result will appear here automatically.": [
    "עדיין בתהליך. בקשות מסוימות אורכות יותר זמן; התוצאה תופיע כאן אוטומטית.",
    "ما زال التنفيذ جاريًا. بعض الطلبات تستغرق وقتًا أطول؛ ستظهر النتيجة هنا تلقائيًا."
  ],
  "Studio connected": [
    "הסטודיו מחובר",
    "الاستوديو متصل"
  ],
  "Sun": [
    "א׳",
    "الأحد"
  ],
  "THE BIGGER PICTURE": [
    "התמונה המלאה",
    "الصورة الكاملة"
  ],
  "The Facebook page ID should contain only numbers.": [
    "מזהה עמוד הפייסבוק צריך להכיל ספרות בלבד.",
    "يجب أن يتكون معرّف صفحة فيسبوك من أرقام فقط."
  ],
  "The check uses your saved schedules when it starts. Paused, future, and expired recurring tasks are not forced to run. GitHub may take a few minutes to start and finish the check.": [
    "הבדיקה משתמשת בתזמונים השמורים בזמן ההתחלה. משימות קבועות מושהות, עתידיות או שפג תוקפן לא יורצו בכפייה. ייתכן שיחלפו כמה דקות עד ש־GitHub יתחיל ויסיים את הבדיקה.",
    "يستخدم التحقق جداولك المحفوظة عند بدئه. لا تُشغّل قسرًا المهام المتكررة المتوقفة أو المستقبلية أو المنتهية. قد يستغرق GitHub بضع دقائق لبدء التحقق وإكماله."
  ],
  "The current date and selected media details are added automatically. Write instructions for the caption you want.": [
    "התאריך הנוכחי ופרטי המדיה הנבחרת מתווספים אוטומטית. אפשר לכתוב הנחיות לטקסט הרצוי.",
    "يُضاف التاريخ الحالي وتفاصيل الوسائط المختارة تلقائيًا. اكتب تعليمات للنص الذي تريده."
  ],
  "The draft could not be prepared. Try preparing it again after fixing the issue.": [
    "לא ניתן היה להכין את הטיוטה. אפשר לנסות שוב לאחר תיקון הבעיה.",
    "تعذر إعداد المسودة. حاول إعدادها مجددًا بعد حل المشكلة."
  ],
  "The keys to your studio.": [
    "המפתחות לסטודיו שלך.",
    "مفاتيح الاستوديو الخاص بك."
  ],
  "The missed run is ready to review.": [
    "ההרצה שהוחמצה מוכנה לבדיקה.",
    "أصبحت نتيجة التشغيل الفائت جاهزة للمراجعة."
  ],
  "The page you’re sharing with.": [
    "העמוד שאליו מפרסמים.",
    "الصفحة التي تنشر عليها."
  ],
  "The post will wait in your drafts until you choose to publish.": [
    "הפוסט ימתין בטיוטות עד לבחירתך לפרסם.",
    "سينتظر المنشور في المسودات حتى تختار نشره."
  ],
  "The studio connection has not been configured.": [
    "החיבור לסטודיו עדיין לא הוגדר.",
    "لم يُعدّ اتصال الاستوديو بعد."
  ],
  "The studio connection is unavailable. Please try again shortly.": [
    "החיבור לסטודיו אינו זמין. כדאי לנסות שוב בעוד רגע.",
    "اتصال الاستوديو غير متاح. حاول مجددًا بعد قليل."
  ],
  "The studio connection returned an invalid session.": [
    "החיבור לסטודיו החזיר פרטי התחברות לא תקינים.",
    "أعاد اتصال الاستوديو جلسة غير صالحة."
  ],
  "The studio could not complete this request. Please try again.": [
    "הסטודיו לא הצליח להשלים את הבקשה. יש לנסות שוב.",
    "تعذر على الاستوديو إكمال هذا الطلب. حاول مجددًا."
  ],
  "The studio needs a secure connection.": [
    "הסטודיו דורש חיבור מאובטח.",
    "يتطلب الاستوديو اتصالًا آمنًا."
  ],
  "The studio was locked. Sign in again to continue.": [
    "הסטודיו ננעל. יש להיכנס שוב כדי להמשיך.",
    "قُفل الاستوديو. سجّل الدخول مجددًا للمتابعة."
  ],
  "The worker is delayed. This run can still catch up within 24 hours.": [
    "ההרצה מתעכבת. עדיין ניתן להשלים אותה בתוך 24 שעות.",
    "تأخر التنفيذ. ما زال بالإمكان استدراك هذا التشغيل خلال 24 ساعة."
  ],
  "They’re never saved in this website or returned to the browser. To change a key, simply enter a replacement.": [
    "הם אינם נשמרים באתר או מוחזרים לדפדפן. כדי להחליף מפתח, יש להזין מפתח חדש.",
    "لا تُحفظ في هذا الموقع ولا تُعاد إلى المتصفح. لتغيير مفتاح، أدخل بديلًا."
  ],
  "This deletes the draft and cancels its scheduled publication.": [
    "פעולה זו מוחקת את הטיוטה ומבטלת את מועד הפרסום שלה.",
    "سيؤدي ذلك إلى حذف المسودة وإلغاء موعد نشرها."
  ],
  "This is a demo. No post will be sent to Facebook.": [
    "זוהי הדגמה. לא יישלח פוסט לפייסבוק.",
    "هذه تجربة. لن يُرسل أي منشور إلى فيسبوك."
  ],
  "This local time does not exist because of a clock change. Choose another time.": [
    "השעה המקומית הזו אינה קיימת בגלל מעבר שעון. יש לבחור שעה אחרת.",
    "هذا الوقت المحلي غير موجود بسبب تغيير الساعة. اختر وقتًا آخر."
  ],
  "This prompt controls the introduction. The original question, every answer choice, and course links are added automatically.": [
    "ההנחיות משפיעות על ההקדמה. השאלה המקורית, כל אפשרויות התשובה וקישורי הקורס מתווספים אוטומטית.",
    "تتحكم هذه التعليمات في المقدمة. يُضاف السؤال الأصلي وكل خيارات الإجابة وروابط الدورة تلقائيًا."
  ],
  "This publishes the selected media and the caption shown in your preview to Alfred Kour’s Facebook page.": [
    "פעולה זו מפרסמת את המדיה הנבחרת ואת הטקסט שבתצוגה המקדימה בעמוד הפייסבוק של אלפרד קור.",
    "سينشر ذلك الوسائط المختارة والنص الظاهر في المعاينة على صفحة ألفرد كور في فيسبوك."
  ],
  "This run is saved for recovery. Prepare a draft, review it, and publish when ready.": [
    "הרצה זו נשמרה לשחזור. אפשר להכין טיוטה, לבדוק אותה ולפרסם כשהיא מוכנה.",
    "حُفظ هذا التشغيل للاستدراك. أعدّ مسودة وراجعها وانشرها عندما تكون جاهزة."
  ],
  "This run needs review. Open Needs attention in Activity to prepare a missed draft.": [
    "הרצה זו דורשת בדיקה. יש לפתוח את דורש בדיקה בפעילות כדי להכין טיוטה למועד שהוחמץ.",
    "يحتاج هذا التشغيل إلى مراجعة. افتح يحتاج إلى مراجعة في النشاط لإعداد مسودة للموعد الفائت."
  ],
  "This schedule publishes to Facebook without a manual review.": [
    "תזמון זה מפרסם בפייסבוק ללא בדיקה ידנית.",
    "ينشر هذا الجدول على فيسبوك دون مراجعة يدوية."
  ],
  "This uploaded file could not be opened.": [
    "לא ניתן לפתוח את הקובץ שהועלה.",
    "تعذر فتح الملف المرفوع."
  ],
  "This uploaded file does not match the saved post.": [
    "הקובץ שהועלה אינו תואם לפוסט השמור.",
    "لا يطابق الملف المرفوع المنشور المحفوظ."
  ],
  "This uploaded file is incomplete.": [
    "הקובץ שהועלה אינו שלם.",
    "الملف المرفوع غير مكتمل."
  ],
  "Thu": [
    "ה׳",
    "الخميس"
  ],
  "Times shown in Israel time unless specified": [
    "השעות מוצגות לפי שעון ישראל, אלא אם צוין אחרת",
    "الأوقات بتوقيت إسرائيل ما لم يُذكر غير ذلك"
  ],
  "Timezone": [
    "אזור זמן",
    "المنطقة الزمنية"
  ],
  "Toggle navigation": [
    "פתיחה או סגירה של תפריט הניווט",
    "فتح قائمة التنقل أو إغلاقها"
  ],
  "Tue": [
    "ג׳",
    "الثلاثاء"
  ],
  "Turn your ideas into a steady rhythm of posts.": [
    "הופכים רעיונות לשגרה של פרסומים.",
    "حوّل أفكارك إلى منشورات منتظمة."
  ],
  "Unsaved changes": [
    "שינויים שלא נשמרו",
    "تغييرات غير محفوظة"
  ],
  "Update your connections in one place. Saved keys stay private.": [
    "עדכון החיבורים במקום אחד. המפתחות השמורים נשארים פרטיים.",
    "حدّث اتصالاتك في مكان واحد. تبقى المفاتيح المحفوظة خاصة."
  ],
  "Updating your draft…": [
    "הטיוטה מתעדכנת…",
    "جارٍ تحديث المسودة…"
  ],
  "Updating your schedule…": [
    "התזמון מתעדכן…",
    "جارٍ تحديث الجدول…"
  ],
  "Upload cancelled. You can try again.": [
    "ההעלאה בוטלה. אפשר לנסות שוב.",
    "أُلغي الرفع. يمكنك المحاولة مجددًا."
  ],
  "Upload image or video": [
    "העלאת תמונה או סרטון",
    "رفع صورة أو فيديو"
  ],
  "Use Refresh saved values to load your page, folder and model settings. Keys and tokens remain private.": [
    "יש לבחור ברענון הערכים השמורים כדי לטעון את הגדרות העמוד, התיקיות והמודלים. מפתחות ואסימונים נשארים פרטיים.",
    "اختر تحديث القيم المحفوظة لتحميل إعدادات الصفحة والمجلدات والنماذج. تبقى المفاتيح والرموز خاصة."
  ],
  "Use a filename of up to 180 characters without slashes.": [
    "יש להשתמש בשם קובץ באורך של עד 180 תווים, ללא לוכסנים.",
    "استخدم اسم ملف لا يزيد عن 180 حرفًا دون شرطات مائلة."
  ],
  "Used to generate Hebrew captions. API usage is billed to your OpenAI account.": [
    "משמש ליצירת טקסטים בעברית. השימוש ב־API מחויב בחשבון OpenAI שלך.",
    "يُستخدم لإنشاء نصوص بالعبرية. تُحتسب تكلفة استخدام API على حسابك في OpenAI."
  ],
  "Video": [
    "סרטון",
    "فيديو"
  ],
  "Video caption model": [
    "מודל לטקסט של סרטונים",
    "نموذج نصوص الفيديو"
  ],
  "Video folder ID": [
    "מזהה תיקיית סרטונים",
    "معرّف مجلد الفيديوهات"
  ],
  "Video unavailable": [
    "הסרטון אינו זמין",
    "الفيديو غير متاح"
  ],
  "Videos": [
    "סרטונים",
    "فيديوهات"
  ],
  "View all": [
    "הצגת הכל",
    "عرض الكل"
  ],
  "View on Facebook": [
    "צפייה בפייסבוק",
    "العرض على فيسبوك"
  ],
  "View on GitHub": [
    "צפייה ב־GitHub",
    "العرض على GitHub"
  ],
  "WORKSPACE": [
    "מרחב העבודה",
    "مساحة العمل"
  ],
  "Waiting for GitHub": [
    "ממתין ל־GitHub",
    "بانتظار GitHub"
  ],
  "Waiting for the next worker check.": [
    "ממתין לבדיקת ההרצה הבאה.",
    "بانتظار التحقق التالي من التنفيذ."
  ],
  "Waiting for the worker. You can run due tasks now.": [
    "ממתין להרצה. אפשר להריץ עכשיו את המשימות שהגיע מועדן.",
    "بانتظار التنفيذ. يمكنك تشغيل المهام المستحقة الآن."
  ],
  "Waiting for worker": [
    "ממתין להרצה",
    "بانتظار التنفيذ"
  ],
  "Watch selected video": [
    "צפייה בסרטון הנבחר",
    "مشاهدة الفيديو المختار"
  ],
  "Wed": [
    "ד׳",
    "الأربعاء"
  ],
  "When it’s time": [
    "כשמגיע המועד",
    "عند حلول الموعد"
  ],
  "Will prepare a draft for review.": [
    "תוכן טיוטה לבדיקה.",
    "ستُعدّ مسودة للمراجعة."
  ],
  "Will publish when its time arrives.": [
    "יפורסם כשיגיע המועד.",
    "سيُنشر عند حلول موعده."
  ],
  "Workspace": [
    "מרחב העבודה",
    "مساحة العمل"
  ],
  "Workspace totals": [
    "סיכום מרחב העבודה",
    "ملخص مساحة العمل"
  ],
  "Writing your caption…": [
    "טקסט הפוסט נכתב…",
    "جارٍ كتابة نص المنشور…"
  ],
  "YOUR CONNECTION": [
    "החיבור שלך",
    "اتصالك"
  ],
  "YOUR OWN LITTLE PUBLISHING STUDIO": [
    "סטודיו הפרסום הפרטי שלך",
    "استوديو النشر الخاص بك"
  ],
  "YOUR PUBLISHING RHYTHM": [
    "קצב הפרסום שלך",
    "وتيرة نشرك"
  ],
  "Your content, on autopilot.": [
    "התוכן שלך, בטייס אוטומטי.",
    "محتواك، بشكل تلقائي."
  ],
  "Your draft is ready to review": [
    "הטיוטה מוכנה לבדיקה",
    "المسودة جاهزة للمراجعة"
  ],
  "Your ideas, out in the world": [
    "הרעיונות שלך, בחוץ",
    "أفكارك تصل إلى العالم"
  ],
  "Your library of photos, videos, and questions.": [
    "הספרייה שלך לתמונות, סרטונים ושאלות.",
    "مكتبتك للصور والفيديوهات والأسئلة."
  ],
  "Your media will appear here": [
    "המדיה שלך תופיע כאן",
    "ستظهر الوسائط هنا"
  ],
  "Your next post starts with an idea.\nGenerate a draft to see it here.": [
    "הפוסט הבא שלך מתחיל ברעיון.\nאפשר ליצור טיוטה כדי לראות אותה כאן.",
    "يبدأ منشورك القادم بفكرة.\nأنشئ مسودة لتراها هنا."
  ],
  "Your posts and scheduled tasks will appear here.": [
    "הפוסטים והמשימות המתוזמנות שלך יופיעו כאן.",
    "ستظهر منشوراتك ومهامك المجدولة هنا."
  ],
  "Your request has started. The result will appear here automatically.": [
    "הבקשה התחילה. התוצאה תופיע כאן אוטומטית.",
    "بدأ تنفيذ طلبك. ستظهر النتيجة هنا تلقائيًا."
  ],
  "Your selected Drive video": [
    "הסרטון שבחרת מ־Drive",
    "الفيديو الذي اخترته من Drive"
  ],
  "Your selected video": [
    "הסרטון שבחרת",
    "الفيديو الذي اخترته"
  ],
  "Your studio password": [
    "הסיסמה לסטודיו שלך",
    "كلمة مرور الاستوديو"
  ],
  "Your uploaded post is ready to review": [
    "הפוסט שהועלה מוכן לבדיקה",
    "المنشور المرفوع جاهز للمراجعة"
  ],
  "Your uploaded video": [
    "הסרטון שהעלית",
    "الفيديو الذي رفعته"
  ],
  "Your voice, in every post.": [
    "הקול שלך, בכל פוסט.",
    "صوتك، في كل منشور."
  ],
  "Your weekly rhythm": [
    "התזמון השבועי שלך",
    "جدولك الأسبوعي"
  ],
  "You’re using sample content.": [
    "זהו תוכן לדוגמה.",
    "أنت تستخدم محتوى تجريبيًا."
  ],
  "characters": [
    "תווים",
    "حرف"
  ],
  "consistently.": [
    "בעקביות.",
    "الاستمرارية."
  ],
  "draft": [
    "טיוטה",
    "مسودة"
  ],
  "e.g. Morning driving tips": [
    "למשל: טיפים לנהיגה בבוקר",
    "مثلًا: نصائح القيادة الصباحية"
  ],
  "just looking around?": [
    "רק להתרשם?",
    "هل تريد إلقاء نظرة؟"
  ],
  "prompt": [
    "הנחיות",
    "تعليمات"
  ],
  "replacement": [
    "חלופי",
    "بديل"
  ],
  "/ 8,000 characters": [
    "/ 8,000 תווים",
    "/ 8,000 حرف"
  ],
  "Interface language": [
    "שפת הממשק",
    "لغة الواجهة"
  ],
  "Alfred Studio — Your publishing space": [
    "Alfred Studio — מרחב הפרסום שלך",
    "Alfred Studio — مساحة النشر الخاصة بك"
  ],
  "Generate photo draft": [
    "יצירת טיוטת תמונה",
    "إنشاء مسودة بصورة"
  ],
  "Generate video draft": [
    "יצירת טיוטת סרטון",
    "إنشاء مسودة بفيديو"
  ],
  "Generate question draft": [
    "יצירת טיוטת שאלה",
    "إنشاء مسودة بسؤال"
  ],
  "Photo prompt": [
    "הנחיות לתמונה",
    "تعليمات الصور"
  ],
  "Video prompt": [
    "הנחיות לסרטון",
    "تعليمات الفيديو"
  ],
  "Question prompt": [
    "הנחיות לשאלה",
    "تعليمات الأسئلة"
  ],
  "{count} characters": [
    "{count} תווים",
    "{count} حرف"
  ],
  "{count} / {limit} characters": [
    "{count} / {limit} תווים",
    "{count} / {limit} حرف"
  ],
  "Elapsed {minutes}m {seconds}s": [
    "חלפו {minutes} דק׳ ו־{seconds} שנ׳",
    "المدة: {minutes} د و{seconds} ث"
  ],
  "Saving your upload… {progress}%": [
    "הקובץ שהועלה נשמר… {progress}%",
    "جارٍ حفظ الملف المرفوع… {progress}%"
  ],
  "Scheduled for {date}": [
    "מתוזמן ל־{date}",
    "مجدول في {date}"
  ],
  "Last completed check: {date}": [
    "הבדיקה האחרונה שהושלמה: {date}",
    "آخر تحقق مكتمل: {date}"
  ],
  "Page, folder and model values from the last worker check: {date}.": [
    "ערכי העמוד, התיקיות והמודלים מבדיקת ההרצה האחרונה: {date}.",
    "قيم الصفحة والمجلدات والنماذج من آخر تحقق للتنفيذ: {date}."
  ],
  "Edit {name}": [
    "עריכת {name}",
    "تعديل {name}"
  ],
  "Enable {name}": [
    "הפעלת {name}",
    "تفعيل {name}"
  ],
  "Show {label} replacement": [
    "הצגת {label} חלופי",
    "إظهار {label} البديل"
  ],
  "Hide {label} replacement": [
    "הסתרת {label} חלופי",
    "إخفاء {label} البديل"
  ],
  "{message} (demo only)": [
    "{message} (הדגמה בלבד)",
    "{message} (تجريبي فقط)"
  ],
  "Saved {names}.": [
    "נשמרו: {names}.",
    "حُفظ: {names}."
  ],
  "{name} was not saved. {error}": [
    "{name} לא נשמר. {error}",
    "لم يُحفظ {name}. {error}"
  ],
  "Please fill out this field.": [
    "יש למלא את השדה הזה.",
    "يرجى تعبئة هذا الحقل."
  ],
  "Check this value and try again.": [
    "יש לבדוק את הערך ולנסות שוב.",
    "تحقق من هذه القيمة وحاول مجددًا."
  ],
  "Incorrect password. Please try again.": [
    "הסיסמה שגויה. יש לנסות שוב.",
    "كلمة المرور غير صحيحة. حاول مجددًا."
  ],
  "Your session has ended. Enter your password to open the studio.": [
    "החיבור הסתיים. יש להזין סיסמה כדי להיכנס לסטודיו.",
    "انتهت جلستك. أدخل كلمة المرور لفتح الاستوديو."
  ],
  "Too many login attempts. Please try again in 10 minutes.": [
    "ניסיונות כניסה רבים מדי. יש לנסות שוב בעוד 10 דקות.",
    "محاولات تسجيل دخول كثيرة. حاول مجددًا بعد 10 دقائق."
  ],
  "The studio could not complete this request.": [
    "הסטודיו לא הצליח להשלים את הבקשה.",
    "تعذر على الاستوديو إكمال هذا الطلب."
  ],
  "This missed run is not available.": [
    "ההרצה שהוחמצה אינה זמינה.",
    "هذا التشغيل الفائت غير متاح."
  ],
  "This prompt changed. Discard your changes before editing again.": [
    "ההנחיות השתנו. יש לבטל את השינויים לפני עריכה נוספת.",
    "تغيرت التعليمات. تجاهل تغييراتك قبل التعديل مجددًا."
  ],
  "Failed to fetch": [
    "החיבור נכשל. יש לבדוק את החיבור לאינטרנט.",
    "تعذر الاتصال. تحقق من اتصالك بالإنترنت."
  ],
  "Load failed": [
    "הטעינה נכשלה. יש לבדוק את החיבור לאינטרנט.",
    "فشل التحميل. تحقق من اتصالك بالإنترنت."
  ],
  "Optional update": [
    "עדכון אופציונלי",
    "تحديث اختياري"
  ],
  "Optional update · all formats": [
    "עדכון אופציונלי · כל הסוגים",
    "تحديث اختياري · كل الأنواع"
  ],
  "Caption model": [
    "מודל לכתיבת טקסט",
    "نموذج كتابة النص"
  ],
  "Update content sources": [
    "עדכון מקורות תוכן",
    "تحديث مصادر المحتوى"
  ],
  "Leave empty to keep the current folder": [
    "השארת השדה ריק תשמור על התיקייה הקיימת",
    "اتركه فارغًا للاحتفاظ بالمجلد الحالي"
  ],
  "Enter at least one new value to save.": [
    "יש להזין לפחות ערך חדש אחד לשמירה.",
    "أدخل قيمة جديدة واحدة على الأقل للحفظ."
  ],
  "Powered by Cloudflare": [
    "מופעל באמצעות Cloudflare",
    "بدعم من Cloudflare"
  ],
  "Starting": [
    "מתחיל",
    "جارٍ البدء"
  ],
  "Sending your request to the studio. Please keep this tab open.": [
    "הבקשה נשלחת לסטודיו. יש להשאיר את הלשונית פתוחה.",
    "جارٍ إرسال طلبك إلى الاستوديو. اترك علامة التبويب مفتوحة."
  ],
  "The studio is taking longer to start. Your request is already sent; no need to submit it again.": [
    "הסטודיו מתעכב בהתחלה. הבקשה כבר נשלחה ואין צורך לשלוח אותה שוב.",
    "يتأخر الاستوديو في بدء التنفيذ. أُرسل طلبك بالفعل؛ لا حاجة لإرساله مجددًا."
  ],
  "Your request is starting. Keep this tab open; it updates automatically.": [
    "הבקשה מתחילה. יש להשאיר את הלשונית פתוחה; היא מתעדכנת אוטומטית.",
    "يبدأ تنفيذ طلبك. اترك علامة التبويب مفتوحة؛ ستتحدث تلقائيًا."
  ],
  "Checks run every 30 minutes. The latest recurring post catches up within 24 hours; older missed runs need your attention.": [
    "בדיקות רצות כל 30 דקות. הפרסום הקבוע האחרון יושלם בתוך 24 שעות; מועדים ישנים יותר שהוחמצו דורשים בדיקה.",
    "تعمل عمليات التحقق كل 30 دقيقة. يُستدرك آخر منشور متكرر خلال 24 ساعة؛ أما المواعيد الأقدم الفائتة فتحتاج إلى مراجعتك."
  ],
  "Credentials travel over a secure connection and are saved encrypted in your private Cloudflare storage.": [
    "פרטי הגישה נשלחים בחיבור מאובטח ונשמרים מוצפנים באחסון הפרטי שלך ב־Cloudflare.",
    "تُرسل بيانات الوصول عبر اتصال آمن وتُحفظ مشفّرة في مساحة التخزين الخاصة بك على Cloudflare."
  ],
  "Credentials saved securely": [
    "פרטי הגישה נשמרו בבטחה",
    "حُفظت بيانات الوصول بأمان"
  ],
  "The check uses your saved schedules when it starts. Paused, future, and expired recurring tasks are not forced to run. The check usually finishes within a minute.": [
    "הבדיקה משתמשת בתזמונים השמורים בזמן ההתחלה. משימות קבועות מושהות, עתידיות או שפג תוקפן לא יורצו בכפייה. הבדיקה מסתיימת בדרך כלל בתוך דקה.",
    "يستخدم التحقق جداولك المحفوظة عند بدئه. لا تُشغّل قسرًا المهام المتكررة المتوقفة أو المستقبلية أو المنتهية. يكتمل التحقق عادةً خلال دقيقة."
  ],
  "Invalid credential.": [
    "פרטי גישה לא תקינים.",
    "بيانات وصول غير صالحة."
  ],
  "The studio could not start this request. Please try again shortly.": [
    "הסטודיו לא הצליח להתחיל את הבקשה. נסו שוב בעוד רגע.",
    "تعذّر على الاستوديو بدء هذا الطلب. حاول مرة أخرى بعد قليل."
  ],
  "Telegram bot": ["בוט טלגרם", "بوت تيليجرام"],
  "Send photos and videos to a private Telegram bot, chat about the caption, and approve the post with a button. Available after you sign in to your studio.": ["שלחו תמונות וסרטונים לבוט טלגרם פרטי, שוחחו על הכיתוב ואשרו את הפוסט בלחיצת כפתור. זמין לאחר הכניסה לסטודיו שלכם.", "أرسل الصور والفيديو إلى بوت تيليجرام خاص، وناقش النص، ثم وافق على المنشور بزر واحد. متاح بعد تسجيل الدخول إلى الاستوديو."],
  "Loading the bot’s settings…": ["טוען את הגדרות הבוט…", "جارٍ تحميل إعدادات البوت…"],
  "Try again": ["נסו שוב", "حاول مرة أخرى"],
  "Add a bot token to start.": ["הוסיפו טוקן של בוט כדי להתחיל.", "أضف رمز البوت للبدء."],
  "Connected. Messages to the bot reach your studio.": ["מחובר. הודעות לבוט מגיעות לסטודיו שלכם.", "متصل. تصل رسائل البوت إلى الاستوديو."],
  "This bot is connected to another address. Reconnect to use it here.": ["הבוט מחובר לכתובת אחרת. חברו מחדש כדי להשתמש בו כאן.", "هذا البوت متصل بعنوان آخر. أعد الاتصال لاستخدامه هنا."],
  "Not connected yet. Select Reconnect.": ["עדיין לא מחובר. בחרו \"חיבור מחדש\".", "غير متصل بعد. اختر \"إعادة الاتصال\"."],
  "Photos and videos from Telegram, turned into posts.": ["תמונות וסרטונים מטלגרם, שהופכים לפוסטים.", "صور وفيديو من تيليجرام تتحول إلى منشورات."],
  "Connected": ["מחובר", "متصل"],
  "Not connected": ["לא מחובר", "غير متصل"],
  "Telegram’s last delivery error ({date}): {error}": ["שגיאת המסירה האחרונה של טלגרם ({date}): {error}", "آخر خطأ تسليم من تيليجرام ({date}): {error}"],
  "{count} messages are waiting to be delivered.": ["{count} הודעות ממתינות למסירה.", "{count} رسائل بانتظار التسليم."],
  "Reconnect": ["חיבור מחדש", "إعادة الاتصال"],
  "Check status": ["בדיקת מצב", "التحقق من الحالة"],
  "Bot is on": ["הבוט פעיל", "البوت مفعّل"],
  "When off, the bot replies that it is paused and changes nothing.": ["כשהבוט כבוי, הוא עונה שהוא מושהה ולא משנה דבר.", "عند الإيقاف، يردّ البوت بأنه متوقف مؤقتًا ولا يغيّر شيئًا."],
  "Who can use the bot": ["מי יכול להשתמש בבוט", "من يمكنه استخدام البوت"],
  "Only these Telegram accounts can talk to the bot, in private chats.": ["רק חשבונות הטלגרם האלה יכולים לדבר עם הבוט, בצ'אט פרטי.", "يمكن لحسابات تيليجرام هذه فقط التحدث مع البوت، في المحادثات الخاصة."],
  "Telegram user IDs": ["מזהי משתמש בטלגרם", "معرّفات مستخدمي تيليجرام"],
  "Separate IDs with commas. Someone not on the list who sends /start gets their ID from the bot.": ["הפרידו מזהים בפסיקים. מי שלא ברשימה ושולח ‎/start מקבל מהבוט את המזהה שלו.", "افصل المعرّفات بفواصل. من ليس في القائمة ويرسل ‎/start يحصل على معرّفه من البوت."],
  "Bot model": ["מודל הבוט", "نموذج البوت"],
  "Same as the studio ({model})": ["כמו בסטודיו ({model})", "مثل الاستوديو ({model})"],
  "Same as the studio": ["כמו בסטודיו", "مثل الاستوديو"],
  "Captions still follow your saved Photo and Video instructions.": ["הכיתובים עדיין עוקבים אחרי ההנחיות השמורות לתמונות ולסרטונים.", "تتبع النصوص تعليماتك المحفوظة للصور والفيديو."],
  "Refresh the model list": ["רענון רשימת המודלים", "تحديث قائمة النماذج"],
  "Bot keys": ["מפתחות הבוט", "مفاتيح البوت"],
  "Paste a replacement to change a key. Blank fields keep the saved key.": ["הדביקו ערך חדש כדי להחליף מפתח. שדות ריקים שומרים על המפתח השמור.", "ألصق قيمة بديلة لتغيير المفتاح. تحتفظ الحقول الفارغة بالمفتاح المحفوظ."],
  "Bot token": ["טוקן הבוט", "رمز البوت"],
  "Paste a new token from @BotFather": ["הדביקו טוקן חדש מ-@BotFather", "ألصق رمزًا جديدًا من ‎@BotFather"],
  "A new token is checked with Telegram and connected automatically. Also update TELEGRAM_BOT_TOKEN in GitHub Secrets, which sends results back to the chat.": ["טוקן חדש נבדק מול טלגרם ומתחבר אוטומטית. עדכנו גם את TELEGRAM_BOT_TOKEN ב-GitHub Secrets, שבאמצעותו נשלחות התוצאות לצ'אט.", "يُتحقق من الرمز الجديد مع تيليجرام ويُوصل تلقائيًا. حدّث أيضًا TELEGRAM_BOT_TOKEN في GitHub Secrets، الذي يرسل النتائج إلى المحادثة."],
  "OpenAI API key for the bot": ["מפתח API של OpenAI לבוט", "مفتاح OpenAI API للبوت"],
  "Saving a new OpenAI key in Connections also updates this one.": ["שמירת מפתח OpenAI חדש בחיבורים מעדכנת גם את המפתח הזה.", "حفظ مفتاح OpenAI جديد في الاتصالات يحدّث هذا المفتاح أيضًا."],
  "Saving keys here needs the gateway secret SETTINGS_KEY. Other settings can still be saved.": ["שמירת מפתחות כאן דורשת את הסוד SETTINGS_KEY בשער. אפשר עדיין לשמור הגדרות אחרות.", "يتطلب حفظ المفاتيح هنا السر SETTINGS_KEY في البوابة. لا يزال بالإمكان حفظ الإعدادات الأخرى."],
  "Changes apply to the next message.": ["השינויים חלים מההודעה הבאה.", "تسري التغييرات من الرسالة التالية."],
  "Save bot settings": ["שמירת הגדרות הבוט", "حفظ إعدادات البوت"],
  "Nothing posts without you.": ["שום דבר לא מתפרסם בלעדיכם.", "لا يُنشر شيء دونك."],
  "The bot suggests a caption and a time. A post is saved, scheduled or published only after you tap Approve in Telegram.": ["הבוט מציע כיתוב ומועד. פוסט נשמר, מתוזמן או מתפרסם רק אחרי שלחצתם על \"אישור\" בטלגרם.", "يقترح البوت نصًا وموعدًا. لا يُحفظ المنشور أو يُجدول أو يُنشر إلا بعد الضغط على \"موافقة\" في تيليجرام."],
  "Keys are encrypted by your gateway and saved in your private repository. They’re never returned to this page.": ["המפתחות מוצפנים על ידי השער שלכם ונשמרים במאגר הפרטי. הם אף פעם לא מוחזרים לעמוד הזה.", "تُشفَّر المفاتيح بواسطة البوابة وتُحفظ في مستودعك الخاص. لا تُعاد أبدًا إلى هذه الصفحة."],
  "Telegram lets bots download files up to 20 MB. Upload larger videos here in Create a post.": ["טלגרם מאפשר לבוטים להוריד קבצים עד 20MB. סרטונים גדולים יותר העלו כאן, ביצירת פוסט.", "يسمح تيليجرام للبوتات بتنزيل ملفات حتى 20 ميغابايت. ارفع الفيديو الأكبر هنا في إنشاء منشور."],
  "Telegram user IDs contain only numbers. Add up to 20.": ["מזהי משתמש בטלגרם מכילים רק ספרות. אפשר להוסיף עד 20.", "تتكون معرّفات تيليجرام من أرقام فقط. أضف حتى 20."],
  "Change a setting or enter a replacement key to save.": ["שנו הגדרה או הזינו מפתח חדש כדי לשמור.", "غيّر إعدادًا أو أدخل مفتاحًا بديلًا للحفظ."],
  "Bot settings saved. They apply to the next message.": ["הגדרות הבוט נשמרו. הן חלות מההודעה הבאה.", "تم حفظ إعدادات البوت. تسري من الرسالة التالية."],
  "The OpenAI key was saved, but the Telegram bot still has the old key. Update it in Settings → Telegram bot.": ["מפתח OpenAI נשמר, אבל לבוט הטלגרם עדיין יש את המפתח הישן. עדכנו אותו בהגדרות ← בוט טלגרם.", "تم حفظ مفتاح OpenAI، لكن بوت تيليجرام لا يزال يستخدم المفتاح القديم. حدّثه في الإعدادات ← بوت تيليجرام."],
  "The bot is connected to your studio.": ["הבוט מחובר לסטודיו שלכם.", "البوت متصل بالاستوديو."],
  "The bot is on.": ["הבוט פעיל.", "البوت مفعّل."],
  "The bot is paused.": ["הבוט מושהה.", "البوت متوقف مؤقتًا."],
  "Add a bot token first.": ["הוסיפו קודם טוקן של בוט.", "أضف رمز البوت أولًا."],
  "Telegram did not accept this bot token. Check it in @BotFather.": ["טלגרם לא קיבל את הטוקן. בדקו אותו ב-@BotFather.", "لم يقبل تيليجرام رمز البوت هذا. تحقق منه في ‎@BotFather."],
  "Telegram could not be reached. Try again shortly.": ["לא הצלחנו להגיע לטלגרם. נסו שוב בעוד רגע.", "تعذّر الوصول إلى تيليجرام. حاول مرة أخرى بعد قليل."],
  "Telegram could not complete this request. Try again shortly.": ["טלגרם לא הצליח להשלים את הבקשה. נסו שוב בעוד רגע.", "تعذّر على تيليجرام إكمال هذا الطلب. حاول مرة أخرى بعد قليل."],
  "These settings changed in another session. Reload them and try again.": ["ההגדרות השתנו בחלון אחר. טענו אותן מחדש ונסו שוב.", "تغيّرت هذه الإعدادات في جلسة أخرى. أعد تحميلها وحاول مرة أخرى."],
  "This does not look like a bot token from @BotFather.": ["זה לא נראה כמו טוקן של בוט מ-@BotFather.", "لا يبدو هذا رمز بوت من ‎@BotFather."],
  "Enter a valid OpenAI API key.": ["הזינו מפתח API תקין של OpenAI.", "أدخل مفتاح OpenAI API صالحًا."],
  "Choose a model from the list.": ["בחרו מודל מהרשימה.", "اختر نموذجًا من القائمة."],
  "Invalid Telegram settings.": ["הגדרות טלגרם לא תקינות.", "إعدادات تيليجرام غير صالحة."],
  "Saving keys from the dashboard needs the gateway secret SETTINGS_KEY.": ["שמירת מפתחות מהסטודיו דורשת את הסוד SETTINGS_KEY בשער.", "يتطلب حفظ المفاتيح من الاستوديو السر SETTINGS_KEY في البوابة."],
  "The settings are busy. Try again shortly.": ["ההגדרות תפוסות כרגע. נסו שוב בעוד רגע.", "الإعدادات مشغولة. حاول مرة أخرى بعد قليل."],
  "The gateway secret TELEGRAM_WEBHOOK_SECRET is not set.": ["הסוד TELEGRAM_WEBHOOK_SECRET לא הוגדר בשער.", "لم يتم تعيين السر TELEGRAM_WEBHOOK_SECRET في البوابة."],
  "Connected, but paused. The bot replies that it is paused.": ["מחובר, אבל מושהה. הבוט עונה שהוא מושהה.", "متصل، لكنه متوقف مؤقتًا. يردّ البوت بأنه متوقف."],
  "Replace photo or video": ["החלפת תמונה או סרטון", "استبدال الصورة أو الفيديو"],
  "JPG, PNG, WebP up to 10 MB; MP4 or MOV up to 50 MB. Your caption stays as it is.": ["JPG, PNG, WebP עד 10MB; MP4 או MOV עד 50MB. הטקסט של הפוסט נשאר כמו שהוא.", "JPG وPNG وWebP حتى 10 ميغابايت؛ MP4 أو MOV حتى 50 ميغابايت. يبقى نص المنشور كما هو."],
  "Replacing the photo or video…": ["מחליף את התמונה או הסרטון…", "جارٍ استبدال الصورة أو الفيديو…"],
  "Photo or video replaced": ["התמונה או הסרטון הוחלפו", "تم استبدال الصورة أو الفيديو"],
  "News posts share the original link, so their media cannot be replaced.": ["פוסטים של חדשות משתפים את הקישור המקורי, ולכן אי אפשר להחליף בהם את המדיה.", "تشارك منشورات الأخبار الرابط الأصلي، لذلك لا يمكن استبدال الوسائط فيها."],
  "Choose an uploaded photo or video for this draft.": ["בחרו תמונה או סרטון שהועלו לטיוטה הזו.", "اختر صورة أو فيديو مرفوعًا لهذه المسودة."],
  "Post to": ["לפרסם ב־", "النشر على"],
  "Instagram skipped: link posts can't go to Instagram": ["אינסטגרם דולג: אי אפשר לפרסם פוסט קישור באינסטגרם", "تم تخطي إنستغرام: لا يمكن نشر منشورات الروابط على إنستغرام"],
  "Choose Facebook, Instagram, or both.": ["בחרו פייסבוק, אינסטגרם או את שניהם.", "اختر فيسبوك أو إنستغرام أو كليهما."],
  "The caption is too long for Instagram. Keep it to 2,200 characters, or post to Facebook only.": ["הטקסט ארוך מדי לאינסטגרם. קצרו אותו ל־2,200 תווים, או פרסמו בפייסבוק בלבד.", "النص طويل جدًا لإنستغرام. اختصره إلى 2,200 حرف، أو انشر على فيسبوك فقط."],
  "Check Instagram": ["בדקו באינסטגרם", "تحقق من إنستغرام"],
  "Skipped": ["דולג", "تم التخطي"],
  "Failed": ["נכשל", "فشل"],
  "Not confirmed": ["לא אושר", "غير مؤكد"],
  "Stats need the instagram_manage_insights permission": ["הסטטיסטיקה דורשת את ההרשאה instagram_manage_insights", "تحتاج الإحصاءات إلى إذن instagram_manage_insights"],
  "Instagram stats": ["סטטיסטיקת אינסטגרם", "إحصاءات إنستغرام"],
  "Instagram, last 30 days": ["אינסטגרם, 30 הימים האחרונים", "إنستغرام، آخر 30 يومًا"],
  "Likes": ["לייקים", "الإعجابات"],
  "Comments": ["תגובות", "التعليقات"],
  "Reach": ["חשיפה", "الوصول"],
  "Views": ["צפיות", "المشاهدات"],
  "Saved": ["שמירות", "المحفوظات"],
  "Shares": ["שיתופים", "المشاركات"],
  "Updated {date}": ["עודכן {date}", "تم التحديث {date}"],
  "Refresh stats": ["רענון סטטיסטיקה", "تحديث الإحصاءات"],
  "Fetching Instagram stats…": ["מביא סטטיסטיקה מאינסטגרם…", "جارٍ جلب إحصاءات إنستغرام…"],
  "Instagram stats refreshed": ["סטטיסטיקת אינסטגרם עודכנה", "تم تحديث إحصاءات إنستغرام"],
  "View on Instagram": ["צפייה באינסטגרם", "عرض على إنستغرام"],
  "Skipped on Instagram": ["דולג באינסטגרם", "تم التخطي على إنستغرام"],
  "Link posts can't go to Instagram.": ["אי אפשר לפרסם פוסט קישור באינסטגרם.", "لا يمكن نشر منشورات الروابط على إنستغرام."],
  "Facebook did not confirm the post, so Instagram was not tried.": ["פייסבוק לא אישר את הפוסט, ולכן לא נוסה פרסום באינסטגרם.", "لم يؤكد فيسبوك المنشور، لذلك لم تتم محاولة النشر على إنستغرام."],
  "Instagram is still processing the video.": ["אינסטגרם עדיין מעבד את הסרטון.", "لا يزال إنستغرام يعالج الفيديو."],
  "Recent posts": ["פוסטים אחרונים", "المنشورات الأخيرة"],
  "Instagram: {error}": ["אינסטגרם: {error}", "إنستغرام: {error}"],
  "Instagram did not publish this post.": ["אינסטגרם לא פרסם את הפוסט הזה.", "لم ينشر إنستغرام هذا المنشور."],
  "Publish to Instagram": ["פרסום באינסטגרם", "النشر على إنستغرام"],
  "Publish to Facebook and Instagram": ["פרסום בפייסבוק ובאינסטגרם", "النشر على فيسبوك وإنستغرام"],
  "This publishes the selected media and the caption shown in your preview to Alfred Kour’s Instagram account.": ["פעולה זו מפרסמת את המדיה שנבחרה ואת הטקסט שבתצוגה המקדימה בחשבון האינסטגרם של אלפרד קור.", "سيؤدي ذلك إلى نشر الوسائط المختارة والنص الظاهر في المعاينة على حساب ألفريد كور في إنستغرام."],
  "This publishes the selected media and the caption shown in your preview to Alfred Kour’s Facebook page and Instagram account.": ["פעולה זו מפרסמת את המדיה שנבחרה ואת הטקסט שבתצוגה המקדימה בעמוד הפייסבוק ובחשבון האינסטגרם של אלפרד קור.", "سيؤدي ذلك إلى نشر الوسائط المختارة والنص الظاهر في المعاينة على صفحة ألفريد كور في فيسبوك وحسابه في إنستغرام."],
  "This is a demo. Nothing will be sent to Facebook or Instagram.": ["זוהי הדגמה. שום דבר לא יישלח לפייסבוק או לאינסטגרם.", "هذا عرض تجريبي. لن يُرسل أي شيء إلى فيسبوك أو إنستغرام."],
  "Instagram accepted your post": ["אינסטגרם קיבל את הפוסט", "قبل إنستغرام منشورك"],
  "Facebook and Instagram accepted your post": ["פייסבוק ואינסטגרם קיבלו את הפוסט", "قبل فيسبوك وإنستغرام منشورك"],
  "Facebook accepted your post, but Instagram did not. Open the post for details.": ["פייסבוק קיבל את הפוסט, אבל אינסטגרם לא. פתחו את הפוסט לפרטים.", "قبل فيسبوك منشورك، لكن إنستغرام لم يقبله. افتح المنشور لمعرفة التفاصيل."],
  "Facebook accepted your post. It was skipped on Instagram.": ["פייסבוק קיבל את הפוסט. באינסטגרם הוא דולג.", "قبل فيسبوك منشورك. وتم تخطيه على إنستغرام."],
  "Instagram is processing your video": ["אינסטגרם מעבד את הסרטון", "يعالج إنستغرام الفيديو الخاص بك"],
  "Your Instagram business or creator account.": ["חשבון האינסטגרם העסקי או חשבון היוצר שלכם.", "حسابك التجاري أو حساب صانع المحتوى في إنستغرام."],
  "Instagram account ID": ["מזהה חשבון אינסטגרם", "معرّف حساب إنستغرام"],
  "Instagram uses the Facebook page access token above. Create that token with the instagram_basic and instagram_content_publish permissions.": ["אינסטגרם משתמש באסימון הגישה של עמוד הפייסבוק שלמעלה. צרו את האסימון עם ההרשאות instagram_basic ו־instagram_content_publish.", "يستخدم إنستغرام رمز الوصول لصفحة فيسبوك أعلاه. أنشئ هذا الرمز مع الصلاحيتين instagram_basic وinstagram_content_publish."],
  "The Instagram account ID should contain only numbers.": ["מזהה חשבון האינסטגרם צריך להכיל ספרות בלבד.", "يجب أن يحتوي معرّف حساب إنستغرام على أرقام فقط."],
  "Instagram access token is invalid or expired. Update the Page token in Settings.": ["אסימון הגישה לאינסטגרם לא תקין או שפג תוקפו. עדכנו את אסימון העמוד בהגדרות.", "رمز الوصول إلى إنستغرام غير صالح أو منتهي الصلاحية. حدّث رمز الصفحة في الإعدادات."],
  "Instagram could not fetch the photo or video link. Try again later.": ["אינסטגרם לא הצליח להוריד את התמונה או הסרטון. נסו שוב מאוחר יותר.", "تعذّر على إنستغرام جلب رابط الصورة أو الفيديو. حاول مرة أخرى لاحقًا."],
  "Instagram did not accept the photo shape. It must be between 4:5 (tall) and 1.91:1 (wide).": ["אינסטגרם לא קיבל את מידות התמונה. היחס צריך להיות בין 4:5 (לאורך) ל־1.91:1 (לרוחב).", "لم يقبل إنستغرام أبعاد الصورة. يجب أن تكون بين 4:5 (طولية) و1.91:1 (عرضية)."],
  "Instagram did not accept the photo format. Use a JPEG photo.": ["אינסטגרם לא קיבל את פורמט התמונה. השתמשו בתמונת JPEG.", "لم يقبل إنستغرام تنسيق الصورة. استخدم صورة JPEG."],
  "Instagram did not accept the video format. Use an MP4 or MOV video (H.264, AAC audio).": ["אינסטגרם לא קיבל את פורמט הסרטון. השתמשו בסרטון MP4 או MOV (H.264, שמע AAC).", "لم يقبل إنستغرام تنسيق الفيديو. استخدم فيديو MP4 أو MOV (H.264، صوت AAC)."],
  "The caption is too long for Instagram. Keep it under 2,200 characters.": ["הטקסט ארוך מדי לאינסטגרם. שמרו עליו מתחת ל־2,200 תווים.", "النص طويل جدًا لإنستغرام. اجعله أقل من 2,200 حرف."],
  "Instagram's daily posting limit was reached. Try again tomorrow.": ["הגעתם למגבלת הפרסום היומית של אינסטגרם. נסו שוב מחר.", "تم بلوغ حد النشر اليومي في إنستغرام. حاول مرة أخرى غدًا."],
  "The Instagram account is restricted. Check it in the Instagram app.": ["חשבון האינסטגרם מוגבל. בדקו אותו באפליקציית אינסטגרם.", "حساب إنستغرام مقيّد. تحقق منه في تطبيق إنستغرام."],
  "Instagram rejected the request. Check the account link and permissions.": ["אינסטגרם דחה את הבקשה. בדקו את קישור החשבון ואת ההרשאות.", "رفض إنستغرام الطلب. تحقق من ربط الحساب والصلاحيات."],
  "News posts share a link, which Instagram cannot post. Add Facebook to publish this post.": ["פוסטים של חדשות משתפים קישור, ואינסטגרם לא יכול לפרסם קישור. הוסיפו את פייסבוק כדי לפרסם את הפוסט.", "تشارك منشورات الأخبار رابطًا لا يستطيع إنستغرام نشره. أضف فيسبوك لنشر هذا المنشور."],
  "Test connection": ["בדיקת החיבור", "اختبار الاتصال"],
  "Testing the Facebook and Instagram connection…": ["בודק את החיבור לפייסבוק ולאינסטגרם…", "جارٍ اختبار الاتصال بفيسبوك وإنستغرام…"],
  "Connection test finished": ["בדיקת החיבור הסתיימה", "انتهى اختبار الاتصال"],
  "All checks passed.": ["כל הבדיקות עברו.", "نجحت كل الفحوصات."],
  "Some checks need attention. See what to do below each one.": ["חלק מהבדיקות דורשות טיפול. מה לעשות כתוב מתחת לכל אחת.", "بعض الفحوصات تحتاج إلى انتباه. ستجد ما يجب فعله تحت كل واحد منها."],
  "Last test: {date}": ["בדיקה אחרונה: {date}", "آخر اختبار: {date}"],
  "Passed": ["עבר", "نجح"],
  "Missing (optional)": ["חסר (לא חובה)", "ناقص (اختياري)"],
  "Make a new page access token in the Graph API Explorer and save it here.": ["צרו אסימון גישה חדש לדף ב־Graph API Explorer ושמרו אותו כאן.", "أنشئ رمز وصول جديدًا للصفحة في Graph API Explorer واحفظه هنا."],
  "No page access token is saved.": ["לא נשמר אסימון גישה לדף.", "لم يُحفظ رمز وصول للصفحة."],
  "Paste a page access token above and save it.": ["הדביקו למעלה אסימון גישה לדף ושמרו אותו.", "الصق رمز وصول للصفحة في الأعلى واحفظه."],
  "The token works. It expires on {date}.": ["האסימון עובד. הוא יפוג ב־{date}.", "الرمز يعمل. تنتهي صلاحيته في {date}."],
  "Make a new token before then.": ["צרו אסימון חדש לפני כן.", "أنشئ رمزًا جديدًا قبل ذلك."],
  "The token works and does not expire.": ["האסימון עובד ואינו פג.", "الرمز يعمل ولا تنتهي صلاحيته."],
  "The token expired on {date}.": ["תוקף האסימון פג ב־{date}.", "انتهت صلاحية الرمز في {date}."],
  "Facebook did not accept the token.": ["פייסבוק לא קיבל את האסימון.", "لم يقبل فيسبوك الرمز."],
  "The Facebook page ID is not set.": ["מזהה דף הפייסבוק לא הוגדר.", "لم يُضبط معرّف صفحة فيسبوك."],
  "Enter the page ID above and save it.": ["הזינו למעלה את מזהה הדף ושמרו אותו.", "أدخل معرّف الصفحة في الأعلى واحفظه."],
  "The token can post to the page {name}.": ["האסימון יכול לפרסם בדף {name}.", "يستطيع الرمز النشر في الصفحة {name}."],
  "The token does not give access to the page {id}.": ["האסימון לא נותן גישה לדף {id}.", "لا يمنح الرمز وصولًا إلى الصفحة {id}."],
  "Make the token for this page, or check the page ID.": ["צרו את האסימון עבור הדף הזה, או בדקו את מזהה הדף.", "أنشئ الرمز لهذه الصفحة، أو تحقق من معرّف الصفحة."],
  "Permission {name} is granted.": ["ההרשאה {name} ניתנה.", "الصلاحية {name} ممنوحة."],
  "Permission {name} was not checked.": ["ההרשאה {name} לא נבדקה.", "لم تُفحص الصلاحية {name}."],
  "Fix the token first.": ["תקנו קודם את האסימון.", "أصلح الرمز أولًا."],
  "Permission {name} is missing.": ["ההרשאה {name} חסרה.", "الصلاحية {name} ناقصة."],
  "Not needed to post. Add it later to see post stats.": ["לא נדרשת לפרסום. הוסיפו אותה בהמשך כדי לראות נתונים על הפוסטים.", "غير مطلوبة للنشر. أضفها لاحقًا لرؤية إحصاءات المنشورات."],
  "Make a new token with {name} ticked, then save it here.": ["צרו אסימון חדש עם {name} מסומנת, ואז שמרו אותו כאן.", "أنشئ رمزًا جديدًا مع تحديد {name}، ثم احفظه هنا."],
  "The Instagram account ID is not set.": ["מזהה חשבון האינסטגרם לא הוגדר.", "لم يُضبط معرّف حساب إنستغرام."],
  "Enter the Instagram account ID above and save it.": ["הזינו למעלה את מזהה חשבון האינסטגרם ושמרו אותו.", "أدخل معرّف حساب إنستغرام في الأعلى واحفظه."],
  "The Instagram account link was not checked.": ["הקישור לחשבון האינסטגרם לא נבדק.", "لم يُفحص ربط حساب إنستغرام."],
  "Fix the Facebook checks first.": ["תקנו קודם את בדיקות הפייסבוק.", "أصلح فحوصات فيسبوك أولًا."],
  "The page has no linked Instagram business account.": ["לדף אין חשבון אינסטגרם עסקי מקושר.", "لا يوجد حساب إنستغرام تجاري مرتبط بالصفحة."],
  "Link the Instagram account to the page in Meta Business Suite.": ["קשרו את חשבון האינסטגרם לדף ב־Meta Business Suite.", "اربط حساب إنستغرام بالصفحة في Meta Business Suite."],
  "The page is linked to a different Instagram account ({id}).": ["הדף מקושר לחשבון אינסטגרם אחר ({id}).", "الصفحة مرتبطة بحساب إنستغرام آخر ({id})."],
  "Use that ID as the Instagram account ID, or link the right account to the page.": ["השתמשו במזהה הזה כמזהה חשבון האינסטגרם, או קשרו לדף את החשבון הנכון.", "استخدم هذا المعرّف كمعرّف حساب إنستغرام، أو اربط الحساب الصحيح بالصفحة."],
  "The Instagram account {id} is linked to the page.": ["חשבון האינסטגרם {id} מקושר לדף.", "حساب إنستغرام {id} مرتبط بالصفحة."],
  "Instagram is not supported in this installation.": ["אינסטגרם לא נתמך בהתקנה הזאת.", "إنستغرام غير مدعوم في هذا التثبيت."],
  "Save the Facebook page access token, the Facebook page ID and the OpenAI API key, then test the connection again.": ["שמרו את אסימון הגישה לדף הפייסבוק, את מזהה הדף ואת מפתח ה־API של OpenAI, ואז בדקו שוב את החיבור.", "احفظ رمز وصول صفحة فيسبوك ومعرّف الصفحة ومفتاح OpenAI API، ثم اختبر الاتصال مرة أخرى."],
  "Write a separate Instagram caption": ["כתבו כיתוב נפרד לאינסטגרם", "اكتب وصفاً منفصلاً لإنستغرام"],
  "Instagram caption": ["כיתוב לאינסטגרם", "وصف إنستغرام"],
  "Use the shared caption": ["השתמשו בכיתוב המשותף", "استخدم الوصف المشترك"],
  "Instagram caption lines (optional)": ["שורות לכיתוב באינסטגרם (אופציונלי)", "أسطر وصف إنستغرام (اختياري)"],
  "Extra instructions for the Instagram caption, for example hashtags. Instagram captions can have up to 2,200 characters.": ["הוראות נוספות לכיתוב באינסטגרם, למשל האשטגים. כיתוב באינסטגרם יכול להכיל עד 2,200 תווים.", "تعليمات إضافية لوصف إنستغرام، مثل الوسوم. يمكن أن يصل طول وصف إنستغرام إلى 2,200 حرف."],
  "Write a separate Instagram caption when posting to both": ["כתבו כיתוב נפרד לאינסטגרם כשמפרסמים בשתי הרשתות", "اكتب وصفاً منفصلاً لإنستغرام عند النشر على الشبكتين"],
  "The Instagram caption lines must be text of up to 2,000 characters.": ["שורות הכיתוב לאינסטגרם חייבות להיות טקסט של עד 2,000 תווים.", "يجب أن تكون أسطر وصف إنستغرام نصاً من 2,000 حرف كحد أقصى."],
  "The Instagram caption must contain at most 12,000 characters.": ["כיתוב האינסטגרם יכול להכיל עד 12,000 תווים.", "يمكن أن يحتوي وصف إنستغرام على 12,000 حرف كحد أقصى."],
};
