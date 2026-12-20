// pages/publish/publish.js - 发布教材（分步表单）
const { call } = require('../../utils/cloud');
const { uploadImage } = require('../../utils/util');
const { getCampus } = require('../../utils/campus');
const {
  CONDITION, DEPARTMENTS, GRADES, TERMS, CAMPUSES,
} = require('../../utils/constants');

Page({
  data: {
    step: 1, // 1拍照 2书籍信息 3关联课程 4品相 5定价 6确认
    // 书籍信息
    coverPath: '',
    coverFileID: '',
    title: '',
    author: '',
    publisher: '',
    edition: '',
    isbn: '',
    originalPrice: '',
    category: 'textbook',
    categories: [
      { key: 'textbook', label: '教材教辅' },
      { key: 'exam', label: '考研考证' },
      { key: 'literature', label: '文学小说' },
      { key: 'other', label: '其他' },
    ],
    // 课程
    departments: DEPARTMENTS,
    grades: GRADES,
    terms: TERMS,
    courses: [], // [{department, grade, term, courseName}]
    courseName: '',
    courseText: '未选择课程',
    deptIndex: -1,
    gradeIndex: -1,
    termIndex: -1,
    // 品相
    condition: '',
    conditionOptions: ['S', 'A', 'B', 'C'],
    conditionMap: CONDITION,
    notes: false,
    water: false,
    missing: false,
    accessories: true,
    // 照片
    extraImages: [],
    // 定价
    price: '',
    refPrice: 0,
    // 物流
    campusIndex: 0,
    campuses: CAMPUSES,
    delivery: { pickup: true, errand: false, express: false },
    submitting: false,
  },

  onLoad(options) {
    const campus = getCampus();
    if (campus) this.setData({ campusIndex: CAMPUSES.indexOf(campus) });
    if (!options || options.fromAgent !== '1') return;
    const { takeDraft } = require('../../utils/agent-draft');
    const draft = takeDraft('publish');
    if (!draft) return;
    const patch = { agentDraft: true };
    ['title', 'author', 'edition', 'isbn', 'originalPrice', 'price', 'condition'].forEach(key => {
      if (draft[key] !== undefined && draft[key] !== '') patch[key] = String(draft[key]);
    });
    if (draft.campus && CAMPUSES.includes(draft.campus)) patch.campusIndex = CAMPUSES.indexOf(draft.campus);
    this.setData(patch);
  },

  // ===== 步骤1：拍照/选图 + ISBN =====
  chooseCover() {
    // 发布教材前检查资料（云函数也会再次校验）
    call('login', { action: 'profile' }).then((res) => {
      const u = res.user || {};
      if (!u.profileComplete) {
        wx.showModal({
          title: '请先完善资料',
          content: '发布教材前需要先填写昵称、学号、学院、年级',
          confirmText: '去完善',
          success: (r) => { if (r.confirm) wx.navigateTo({ url: '/pages/verify/verify' }); },
        });
        return;
      }
      this._chooseCover();
    }).catch(() => this._chooseCover());
  },

  _chooseCover() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        this.setData({ coverPath: path });
        this.recognizeISBN(path);
      },
    });
  },

  // 使用微信OCR识别ISBN（serviceMarket），失败则手动输入
  recognizeISBN(path) {
    wx.showLoading({ title: '识别ISBN中...' });
    const fs = wx.getFileSystemManager();
    fs.readFile({
      filePath: path,
      encoding: 'base64',
      success: (fileRes) => {
        wx.serviceMarket.invokeService({
          service: 'wx79ac3de8be320b71', // 微信OCR服务
          api: 'OcrAllInOne',
          data: {
            img_data: fileRes.data,
            data_type: 2,
            ocr_type: 8, // 数字识别，用于ISBN
          },
          success: (res) => {
            wx.hideLoading();
            const items = (res.data && res.data.ocr_comm_res && res.data.ocr_comm_res.items_list) || [];
            // 从识别结果中提取13位/10位数字
            let isbn = '';
            for (const it of items) {
              const m = (it.text || '').replace(/[^0-9Xx]/g, '');
              if (m.length === 13 || m.length === 10) { isbn = m; break; }
            }
            if (isbn) {
              this.setData({ isbn });
              this.queryBookByISBN(isbn);
            } else {
              wx.showToast({ title: '未识别到ISBN，请手动输入', icon: 'none' });
            }
          },
          fail: () => {
            wx.hideLoading();
            wx.showToast({ title: 'OCR不可用，请手动输入ISBN', icon: 'none' });
          },
        });
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '读取图片失败', icon: 'none' });
      },
    });
  },

  onISBNInput(e) {
    this.setData({ isbn: e.detail.value });
  },

  onISBNConfirm() {
    const { isbn } = this.data;
    if (isbn && (isbn.length === 13 || isbn.length === 10)) {
      this.queryBookByISBN(isbn);
    } else {
      wx.showToast({ title: '请输入正确的ISBN', icon: 'none' });
    }
  },

  // 通过云函数查询书籍信息
  queryBookByISBN(isbn) {
    wx.showLoading({ title: '查询书籍信息...' });
    call('isbn', { isbn })
      .then((info) => {
        wx.hideLoading();
        if (info && info.title) {
          this.setData({
            title: info.title || '',
            author: info.author || '',
            publisher: info.publisher || '',
            originalPrice: info.price ? String(Math.round(info.price)) : this.data.originalPrice,
          });
          wx.showToast({ title: '已自动填充书籍信息', icon: 'success' });
        } else {
          wx.showToast({ title: '未查询到，请手动填写', icon: 'none' });
        }
      })
      .catch(() => {
        wx.hideLoading();
        wx.showToast({ title: '查询失败，请手动填写', icon: 'none' });
      });
  },

  // ===== 步骤2：信息确认 =====
  onFieldInput(e) {
    const { field } = e.currentTarget.dataset;
    this.setData({ [field]: e.detail.value });
  },

  onCategoryTap(e) {
    this.setData({ category: e.currentTarget.dataset.key });
  },

  goStep2() {
    if (!this.data.coverPath) return wx.showToast({ title: '请先上传封面照片', icon: 'none' });
    this.setData({ step: 2 });
  },

  goStep3() {
    const { title, author, originalPrice } = this.data;
    if (!title) return wx.showToast({ title: '请填写书名', icon: 'none' });
    if (!author) return wx.showToast({ title: '请填写作者', icon: 'none' });
    if (!originalPrice || Number(originalPrice) <= 0) return wx.showToast({ title: '请填写定价', icon: 'none' });
    this.setData({ step: 3 });
  },

  // ===== 步骤3：关联课程 =====
  onPickerChange(e) {
    const { type } = e.currentTarget.dataset;
    const idx = Number(e.detail.value);
    if (type === 'dept') this.setData({ deptIndex: idx });
    if (type === 'grade') this.setData({ gradeIndex: idx });
    if (type === 'term') this.setData({ termIndex: idx });
  },

  onCourseNameInput(e) {
    this.setData({ courseName: e.detail.value });
  },

  updateCourseText() {
    const courses = this.data.courses;
    const text = courses.length === 0 ? '未选择课程'
      : courses.length === 1 ? courses[0].courseName
        : courses[0].courseName + ' 等' + courses.length + '门';
    this.setData({ courseText: text });
  },

  addCourse() {
    const { courses, deptIndex, gradeIndex, termIndex, courseName, departments, grades, terms } = this.data;
    if (courses.length >= 3) return wx.showToast({ title: '最多关联3门课程', icon: 'none' });
    if (deptIndex < 0) return wx.showToast({ title: '请选择学院', icon: 'none' });
    if (gradeIndex < 0) return wx.showToast({ title: '请选择年级', icon: 'none' });
    if (termIndex < 0) return wx.showToast({ title: '请选择学期', icon: 'none' });
    if (!courseName.trim()) return wx.showToast({ title: '请输入课程名称', icon: 'none' });
    courses.push({
      department: departments[deptIndex],
      grade: grades[gradeIndex],
      term: terms[termIndex],
      courseName: courseName.trim(),
    });
    this.setData({ courses, courseName: '', deptIndex: -1, gradeIndex: -1, termIndex: -1 });
    this.updateCourseText();
  },

  removeCourse(e) {
    const idx = e.currentTarget.dataset.index;
    const courses = this.data.courses;
    courses.splice(idx, 1);
    this.setData({ courses });
    this.updateCourseText();
  },

  goStep4() {
    this.setData({ step: 4 }); // 课程可跳过（非教材类）
  },

  // ===== 步骤4：品相 + 照片 =====
  onConditionTap(e) {
    const condition = e.currentTarget.dataset.v;
    const { calcRefPrice } = require('../../utils/util');
    const ref = calcRefPrice(Number(this.data.originalPrice), condition);
    this.setData({ condition, refPrice: ref });
  },

  onCheckToggle(e) {
    const { key } = e.currentTarget.dataset;
    this.setData({ [key]: !this.data[key] });
  },

  chooseExtraImages() {
    const remain = 3 - this.data.extraImages.length;
    if (remain <= 0) return;
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        this.setData({
          extraImages: this.data.extraImages.concat(res.tempFiles.map((f) => f.tempFilePath)),
        });
      },
    });
  },

  removeImage(e) {
    const idx = e.currentTarget.dataset.index;
    const arr = this.data.extraImages;
    arr.splice(idx, 1);
    this.setData({ extraImages: arr });
  },

  goStep5() {
    if (!this.data.condition) return wx.showToast({ title: '请选择品相等级', icon: 'none' });
    if (this.data.extraImages.length < 2) return wx.showToast({ title: '请至少上传2张实物照片（内页+瑕疵）', icon: 'none' });
    this.setData({ step: 5 });
  },

  // ===== 步骤5：定价 + 物流 =====
  onPriceInput(e) {
    this.setData({ price: e.detail.value });
  },

  useRefPrice() {
    this.setData({ price: String(this.data.refPrice) });
  },

  onCampusChange(e) {
    this.setData({ campusIndex: Number(e.detail.value) });
  },

  onDeliveryToggle(e) {
    const { key } = e.currentTarget.dataset;
    const delivery = { ...this.data.delivery };
    delivery[key] = !delivery[key];
    if (!delivery.pickup && !delivery.errand && !delivery.express) {
      return wx.showToast({ title: '至少选择一种物流方式', icon: 'none' });
    }
    this.setData({ delivery });
  },

  goStep6() {
    const { price } = this.data;
    if (!price || Number(price) <= 0) return wx.showToast({ title: '请填写参考价', icon: 'none' });
    if (Number(price) > 200) return wx.showToast({ title: '参考价需在200元以内', icon: 'none' });
    this.setData({ step: 6 });
  },

  // ===== 提交发布 =====
  async submit() {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    wx.showLoading({ title: '上传图片中...', mask: true });
    try {
      // 上传封面 + 实物照片到云存储
      const coverID = await uploadImage(this.data.coverPath, 'books');
      const extraIDs = [];
      for (const p of this.data.extraImages) {
        extraIDs.push(await uploadImage(p, 'books'));
      }
      wx.showLoading({ title: '发布中...', mask: true });
      await call('book', {
        action: 'create',
        book: {
          title: this.data.title,
          author: this.data.author,
          publisher: this.data.publisher,
          edition: this.data.edition,
          isbn: this.data.isbn,
          originalPrice: Number(this.data.originalPrice),
          price: Number(this.data.price),
          category: this.data.category,
          condition: this.data.condition,
          conditionNotes: {
            notes: this.data.notes,
            water: this.data.water,
            missing: this.data.missing,
            accessories: this.data.accessories,
          },
          images: [coverID].concat(extraIDs),
          courses: this.data.courses,
          campus: this.data.campuses[this.data.campusIndex],
          delivery: this.data.delivery,
        },
      });
      wx.hideLoading();
      wx.showToast({ title: '发布成功', icon: 'success' });
      // 发布成功后跳转到我的书架
      setTimeout(() => {
        wx.setStorageSync('publish_from', '');
        wx.redirectTo({ url: '/pages/my-books/my-books' });
      }, 1200);
    } catch (err) {
      wx.hideLoading();
      const msg = err.message || '';
      if (msg.includes('资料')) {
        wx.showModal({
          title: '请先完善资料',
          content: '发布教材前需要先填写昵称、学号、学院、年级',
          confirmText: '去完善',
          success: (r) => { if (r.confirm) wx.navigateTo({ url: '/pages/verify/verify' }); },
        });
      } else {
        wx.showToast({ title: msg || '发布失败，请重试', icon: 'none' });
      }
      this.setData({ submitting: false });
    }
  },
});
