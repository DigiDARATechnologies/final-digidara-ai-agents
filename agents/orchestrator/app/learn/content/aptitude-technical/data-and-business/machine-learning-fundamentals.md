---
title: Machine learning fundamentals
summary: Types of machine learning, the ML workflow, common algorithms, overfitting and the bias–variance trade-off, train/test splits and the metrics asked in aptitude tests (accuracy, precision, recall, F1, RMSE).
agent_category: Technical Aptitude
agent_topic:
- Machine Learning Fundamentals
takeaways:
- Supervised learning uses labelled data; unsupervised finds structure without labels
- Overfitting = great on training data, poor on new data; fix with more data, regularisation, simpler models
- Precision = TP/(TP + FP); recall = TP/(TP + FN)
---
## Types of learning

| Type | Data | Tasks | Examples |
| --- | --- | --- | --- |
| Supervised | inputs with labels | classification, regression | spam filter, house prices |
| Unsupervised | no labels | clustering, dimensionality reduction | customer segments, PCA |
| Reinforcement | rewards from actions | decision making | game playing, robotics |

## The workflow

1. Define the problem and metric.
2. Collect and clean data (missing values, outliers).
3. Feature engineering and scaling.
4. Split: train / validation / test (e.g. 70 / 15 / 15).
5. Train models; tune hyperparameters with cross-validation.
6. Evaluate on the test set once; deploy and monitor.

## Common algorithms

| Algorithm | Type | Note |
| --- | --- | --- |
| Linear regression | regression | fits a straight line; minimises squared error |
| Logistic regression | classification | outputs a probability with the sigmoid |
| Decision tree | both | easy to explain; overfits if deep |
| Random forest | both | many trees voting; robust |
| k-nearest neighbours | both | uses the k closest examples |
| SVM | classification | maximum-margin boundary |
| k-means | clustering | k centres, assign to nearest |
| Neural network | both | layers of weighted sums and activations |

## Overfitting and bias–variance

| | Underfitting | Overfitting |
| --- | --- | --- |
| Training error | high | very low |
| Test error | high | high |
| Cause | model too simple (high bias) | model too complex (high variance) |
| Fix | more features, complex model | more data, regularisation (L1/L2), dropout, pruning |

## Metrics

:::example Confusion matrix
A spam filter on 100 emails: TP = 40, FP = 10, FN = 5, TN = 45.

**Solution.**
- Accuracy = (40 + 45)/100 = **85%**
- Precision = 40/50 = **80%**
- Recall = 40/45 ≈ **88.9%**
- F1 = 2PR/(P + R) ≈ **84.2%**
:::

| Regression metric | Meaning |
| --- | --- |
| MAE | average absolute error |
| RMSE | square root of average squared error (punishes big errors) |
| R² | share of variance explained (1 is perfect) |

:::tip
With imbalanced data (1% fraud), accuracy misleads: predicting "no fraud" always scores 99%. Use precision, recall, F1 or ROC-AUC.
:::

## Practice

**Q1.** Grouping customers with no labels is which type? **Answer: Unsupervised (clustering).**

**Q2.** TP = 30, FN = 10. Recall? **Answer: 75%.**

**Q3.** Training accuracy 99%, test accuracy 70%. Problem? **Answer: Overfitting.**

:::practice aptitude
Practise technical questions in the Aptitude Trainer.
:::
